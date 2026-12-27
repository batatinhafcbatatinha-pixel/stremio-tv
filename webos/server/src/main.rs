//! Torrent streaming server that runs on the TV itself, so the app can play
//! torrents without a PC. It answers the part of Stremio's server API the TV app
//! and stremio-core use (`/settings`, `/{infoHash}/{fileIdx}` with HTTP ranges,
//! `stats.json`, `/{infoHash}/create`) and downloads with librqbit, only the file
//! being watched, pieces in playback order.
//!
//! What it does not do, unlike the Stremio server on a PC: no ffmpeg, so no
//! frame strip, no transcoding and no embedded-track listing. Torrents are a
//! per-playback cache, deleted a few minutes after the last read.
//!
//! Usage: `stremio-tv-server [cache dir]`; `TV_SERVER_LISTEN` (default
//! `127.0.0.1:11470`) and `TV_SERVER_IDLE_SECS` (default 180) override the rest.

mod seeders;

use axum::{
    body::{Body, Bytes},
    extract::{Path, Query, RawQuery, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use futures::StreamExt;
use librqbit::{
    api::TorrentIdOrHash, AddTorrent, AddTorrentOptions, AddTorrentResponse, ManagedTorrent, ManagedTorrentState, Session,
    SessionOptions,
};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    io::SeekFrom,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, AtomicUsize, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tokio::io::{AsyncReadExt, AsyncSeekExt};

/// How long a torrent nobody reads stays while another one is being watched.
const ABANDONED: Duration = Duration::from_secs(10);
/// Data kept behind the playing position, for short rewinds.
const KEEP_BEHIND: u64 = 48 * 1024 * 1024;
/// What the player may keep in memory, when the app reports it (`/buffered`),
/// but never under PLAYER_SECONDS.
const PLAYER_BYTES: f64 = 40e6;
const PLAYER_SECONDS: f64 = 8.0;
/// A report holds this long at most: an app that stops reporting is served as usual.
const HOLD: Duration = Duration::from_secs(2);

/// How much torrent data the cache may hold: TV_SERVER_CACHE_MB, or 60% of the
/// free space where it lives (up to 2 GB). Never more than is free: a floor of
/// 200 MB filled the disk of a 2018 LG, and nothing could be installed or played.
fn cache_budget(cache: &std::path::Path) -> u64 {
    if let Some(mb) = std::env::var("TV_SERVER_CACHE_MB").ok().and_then(|s| s.parse::<u64>().ok()) {
        return mb * 1_000_000;
    }
    free_space(cache).map(|free| (free * 6 / 10).min(2_000_000_000)).unwrap_or(2_000_000_000)
}

#[cfg(unix)]
fn free_space(path: &std::path::Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(path.as_os_str().as_bytes()).ok()?;
    let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
    (unsafe { libc::statvfs(c.as_ptr(), &mut st) } == 0).then(|| st.f_bavail as u64 * st.f_frsize as u64)
}

#[cfg(not(unix))]
fn free_space(_path: &std::path::Path) -> Option<u64> {
    None
}

/// Gives the disk blocks of a byte range back to the filesystem; the file keeps
/// its size and reads zeros there.
#[cfg(unix)]
fn punch_hole(path: &std::path::Path, offset: u64, len: u64) -> std::io::Result<()> {
    use std::os::unix::io::AsRawFd;
    let file = std::fs::OpenOptions::new().write(true).open(path)?;
    let mode = libc::FALLOC_FL_PUNCH_HOLE | libc::FALLOC_FL_KEEP_SIZE;
    match unsafe { libc::fallocate(file.as_raw_fd(), mode, offset as libc::off_t, len as libc::off_t) } {
        0 => Ok(()),
        _ => Err(std::io::Error::last_os_error()),
    }
}

#[cfg(not(unix))]
fn punch_hole(_path: &std::path::Path, _offset: u64, _len: u64) -> std::io::Result<()> {
    Ok(())
}

/// Writes a file's data out and drops it from the page cache. A film goes through
/// the disk at several MB/s, and to keep that in memory the kernel swaps the app
/// out until webOS closes it for lack of memory.
#[cfg(target_os = "linux")]
fn drop_cached(path: &std::path::Path) {
    use std::os::unix::io::AsRawFd;
    let Ok(file) = std::fs::OpenOptions::new().write(true).open(path) else { return };
    // Pages still being written stay, and go the next time.
    unsafe {
        libc::sync_file_range(file.as_raw_fd(), 0, 0, libc::SYNC_FILE_RANGE_WRITE);
        libc::posix_fadvise(file.as_raw_fd(), 0, 0, libc::POSIX_FADV_DONTNEED);
    }
}

#[cfg(not(target_os = "linux"))]
fn drop_cached(_path: &std::path::Path) {}

/// Public trackers tried with every torrent, besides the ones the addon sent
/// (`/create`) and the DHT.
const TRACKERS: [&str; 8] = [
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://open.stealth.si:80/announce",
    "udp://tracker.torrent.eu.org:451/announce",
    "udp://open.demonii.com:1337/announce",
    "udp://explodie.org:6969/announce",
    "udp://tracker.qu.ax:6969/announce",
    "udp://open.tracker.cl:1337/announce",
    "udp://exodus.desync.com:6969/announce",
];

struct Torrent {
    handle: Arc<ManagedTorrent>,
    files: Mutex<HashSet<usize>>,
    readers: AtomicUsize,
    last_used: Mutex<Instant>,
    /// Byte offset in the torrent last sent to the player: where it is playing.
    position: AtomicU64,
    /// Nothing goes to the player before this (`buffered`).
    hold: Mutex<Option<Instant>>,
}

impl Torrent {
    fn touch(&self) {
        *self.last_used.lock().unwrap() = Instant::now();
    }

    fn held(&self) -> bool {
        self.hold.lock().unwrap().is_some_and(|until| Instant::now() < until)
    }
}

/// Counts an open response body as a reader, so the torrent is not deleted under it.
struct Reader {
    torrent: Arc<Torrent>,
    /// Where the file starts in the torrent.
    base: u64,
    start: u64,
    /// The app's own reader (scenes, voices, faces: ?own=1), not the player.
    own: bool,
    sent: AtomicU64,
    opened: Instant,
}

impl Reader {
    fn new(torrent: Arc<Torrent>, base: u64, start: u64, own: bool) -> Self {
        torrent.readers.fetch_add(1, Ordering::SeqCst);
        torrent.touch();
        Reader { torrent, base, start, own, sent: AtomicU64::new(0), opened: Instant::now() }
    }

    fn sent(&self, bytes: u64) {
        let sent = self.sent.fetch_add(bytes, Ordering::Relaxed) + bytes;
        // The cache window follows the player only (as tizen/service.js).
        if self.own {
            return;
        }
        self.torrent.position.store(self.base + self.start + sent, Ordering::Relaxed);
    }
}

impl Drop for Reader {
    fn drop(&mut self) {
        self.torrent.touch();
        let readers = self.torrent.readers.fetch_sub(1, Ordering::SeqCst) - 1;
        eprintln!(
            "[range] closed at {} after {} bytes, {:.1}s ({readers} open)",
            self.start,
            self.sent.load(Ordering::Relaxed),
            self.opened.elapsed().as_secs_f32()
        );
    }
}

struct App {
    session: Arc<Session>,
    torrents: Mutex<HashMap<String, Arc<Torrent>>>,
    /// Trackers the app sent for a hash (`/{hash}/create`), used when it is added.
    announce: Mutex<HashMap<String, Vec<String>>>,
    adding: tokio::sync::Mutex<()>,
    cache: PathBuf,
    base_url: String,
}

type Shared = Arc<App>;

fn valid_hash(hash: &str) -> bool {
    hash.len() == 40 && hash.bytes().all(|b| b.is_ascii_hexdigit())
}

impl App {
    fn get(&self, hash: &str) -> Option<Arc<Torrent>> {
        self.torrents.lock().unwrap().get(hash).cloned()
    }

    /// The torrent `hash`, added (or widened to `file`) and live.
    /// `file` None: the source did not say which file it is, so the main one.
    async fn torrent(&self, hash: &str, file: Option<usize>) -> anyhow::Result<(Arc<Torrent>, usize)> {
        if let Some(torrent) = self.get(hash) {
            return self.with_file(torrent, file).await;
        }
        let _adding = self.adding.lock().await;
        if let Some(torrent) = self.get(hash) {
            return self.with_file(torrent, file).await;
        }
        let mut magnet = format!("magnet:?xt=urn:btih:{hash}");
        let extra = self.announce.lock().unwrap().get(hash).cloned().unwrap_or_default();
        let mut seen = HashSet::new();
        for tracker in extra.iter().map(String::as_str).chain(TRACKERS) {
            if seen.insert(tracker) {
                magnet.push_str("&tr=");
                magnet.push_str(&urlencode(tracker));
            }
        }
        eprintln!("[torrent] adding {hash} file {file:?}");
        let asked = Instant::now();
        let options = AddTorrentOptions { only_files: Some(vec![file.unwrap_or(0)]), overwrite: true, ..Default::default() };
        let added = tokio::time::timeout(Duration::from_secs(90), self.session.add_torrent(AddTorrent::from_url(magnet), Some(options)))
            .await
            .map_err(|_| anyhow::anyhow!("no peer answered in 90 s"))??;
        let handle = match added {
            AddTorrentResponse::Added(_, handle) | AddTorrentResponse::AlreadyManaged(_, handle) => handle,
            AddTorrentResponse::ListOnly(_) => anyhow::bail!("torrent was only listed"),
        };
        eprintln!("[torrent] {hash} metadata in {:.1}s", asked.elapsed().as_secs_f32());
        let started = Instant::now();
        loop {
            let live = handle.with_state(|state| match state {
                ManagedTorrentState::Live(_) => Ok(true),
                ManagedTorrentState::Error(e) => Err(anyhow::anyhow!("{e:#}")),
                _ => Ok(false),
            })?;
            if live {
                break;
            }
            if started.elapsed() > Duration::from_secs(120) {
                anyhow::bail!("torrent did not start in 120 s");
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        eprintln!("[torrent] {hash} live in {:.1}s", asked.elapsed().as_secs_f32());
        // The files are only known now.
        let first = file.unwrap_or(0);
        let file = file.unwrap_or_else(|| main_file(&handle));
        if file != first {
            self.session.update_only_files(&handle, &HashSet::from([file])).await?;
        }
        let torrent = Arc::new(Torrent {
            handle,
            files: Mutex::new(HashSet::from([file])),
            readers: AtomicUsize::new(0),
            last_used: Mutex::new(Instant::now()),
            position: AtomicU64::new(0),
            hold: Mutex::new(None),
        });
        self.torrents.lock().unwrap().insert(hash.to_owned(), torrent.clone());
        Ok((torrent, file))
    }

    async fn with_file(&self, torrent: Arc<Torrent>, file: Option<usize>) -> anyhow::Result<(Arc<Torrent>, usize)> {
        let file = file.unwrap_or_else(|| main_file(&torrent.handle));
        self.want(&torrent, file).await?;
        Ok((torrent, file))
    }

    /// Adds `file` to the files the torrent downloads.
    async fn want(&self, torrent: &Torrent, file: usize) -> anyhow::Result<()> {
        let files = {
            let mut files = torrent.files.lock().unwrap();
            if !files.insert(file) {
                return Ok(());
            }
            files.clone()
        };
        self.session.update_only_files(&torrent.handle, &files).await
    }

    /// See `drop_cached`: for the files the torrents download.
    fn drop_cached(&self) {
        let torrents: Vec<Arc<Torrent>> = self.torrents.lock().unwrap().values().cloned().collect();
        for torrent in torrents {
            let wanted = torrent.files.lock().unwrap().clone();
            let names: Vec<PathBuf> = torrent
                .handle
                .with_metadata(|m| wanted.iter().filter_map(|&i| m.file_infos.get(i).map(|f| f.relative_filename.clone())).collect())
                .unwrap_or_default();
            for name in names {
                drop_cached(&torrent.handle.output_folder().join(name));
            }
        }
    }

    /// Keeps each torrent's data on disk under `budget` bytes: natural-order
    /// downloading only covers a window ahead of where the player is, and pieces
    /// far from it are deleted (they download again if the player goes back).
    /// A TV may have well under 1 GB free; a film is often 2-4 GB.
    fn keep_disk(&self, budget: u64) {
        let torrents: Vec<Arc<Torrent>> = self.torrents.lock().unwrap().values().cloned().collect();
        for torrent in torrents {
            let Some(live) = torrent.handle.live() else { continue };
            let Ok((piece_len, pieces, files)) = torrent.handle.with_metadata(|m| {
                let files: Vec<(PathBuf, u64, u64, std::ops::Range<u32>)> = m
                    .file_infos
                    .iter()
                    .map(|f| (f.relative_filename.clone(), f.offset_in_torrent, f.len, f.piece_range.clone()))
                    .collect();
                (m.lengths.default_piece_length() as u64, m.lengths.total_pieces(), files)
            }) else {
                continue;
            };
            let at = (torrent.position.load(Ordering::Relaxed) / piece_len) as u32;
            let behind = (KEEP_BEHIND.min(budget / 5) / piece_len) as u32;
            let ahead = ((budget * 3 / 4) / piece_len).max(4) as u32;
            let window = at.saturating_sub(behind)..(at + ahead).min(pieces);
            live.set_download_window(Some(window.clone()));

            let have = live.have_pieces();
            let mut bytes = have.len() as u64 * piece_len;
            if bytes <= budget * 9 / 10 {
                continue;
            }
            // The first and last pieces of each file hold its header and index:
            // players read them again after a seek.
            let wanted = torrent.files.lock().unwrap().clone();
            let edge = |p: u32| {
                files.iter().enumerate().any(|(i, (_, _, _, r))| {
                    wanted.contains(&i) && r.contains(&p) && (p < r.start + 2 || p + 2 >= r.end)
                })
            };
            let mut victims: Vec<u32> = have.into_iter().filter(|p| !window.contains(p) && !edge(*p)).collect();
            victims.sort_by_key(|p| std::cmp::Reverse(p.abs_diff(at)));
            let mut freed = 0;
            for piece in victims {
                if bytes <= budget * 3 / 4 {
                    break;
                }
                if !matches!(live.forget_piece(piece), Ok(true)) {
                    continue;
                }
                bytes -= piece_len;
                freed += 1;
                let (start, end) = (piece as u64 * piece_len, (piece as u64 + 1) * piece_len);
                for (name, offset, len, _) in &files {
                    let (from, to) = (start.max(*offset), end.min(offset + len));
                    if from < to {
                        if let Err(e) = punch_hole(&torrent.handle.output_folder().join(name), from - offset, to - from) {
                            eprintln!("[disk] could not free piece {piece}: {e}");
                        }
                    }
                }
            }
            if freed > 0 {
                eprintln!("[disk] freed {freed} pieces, {} MB kept, playing piece {at}", bytes / 1_000_000);
            }
        }
    }

    /// A source left for another one (it failed, or another was picked) goes sooner:
    /// it would download to the end, taking the line and the disk from the film on screen.
    async fn sweep(&self, idle: Duration) {
        let stale: Vec<(String, Arc<Torrent>)> = {
            let torrents = self.torrents.lock().unwrap();
            let watching = torrents.values().any(|t| t.readers.load(Ordering::SeqCst) > 0);
            let idle = if watching { idle.min(ABANDONED) } else { idle };
            torrents
                .iter()
                .filter(|(_, t)| t.readers.load(Ordering::SeqCst) == 0 && t.last_used.lock().unwrap().elapsed() > idle)
                .map(|(hash, t)| (hash.clone(), t.clone()))
                .collect()
        };
        for (hash, torrent) in stale {
            self.torrents.lock().unwrap().remove(&hash);
            eprintln!("[torrent] {hash} idle, deleting");
            if let Err(e) = self.session.delete(TorrentIdOrHash::Id(torrent.handle.id()), true).await {
                eprintln!("[torrent] delete {hash}: {e:#}");
            }
        }
    }
}

fn urlencode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// The largest video of a torrent, or its largest file.
fn largest_video<'a>(files: impl Iterator<Item = (&'a str, u64)>) -> usize {
    files
        .enumerate()
        .max_by_key(|(i, (name, len))| (mime(name).starts_with("video/"), *len, std::cmp::Reverse(*i)))
        .map_or(0, |(i, _)| i)
}

fn main_file(handle: &Arc<ManagedTorrent>) -> usize {
    let files: Vec<(String, u64)> = handle
        .with_metadata(|m| m.file_infos.iter().map(|f| (f.relative_filename.to_string_lossy().into_owned(), f.len)).collect())
        .unwrap_or_default();
    largest_video(files.iter().map(|(name, len)| (name.as_str(), *len)))
}

fn mime(name: &str) -> &'static str {
    match name.rsplit('.').next().map(str::to_ascii_lowercase).as_deref() {
        Some("mp4" | "m4v") => "video/mp4",
        Some("mkv") => "video/x-matroska",
        Some("webm") => "video/webm",
        Some("avi") => "video/x-msvideo",
        Some("mov") => "video/quicktime",
        Some("ts") => "video/mp2t",
        Some("mpg" | "mpeg") => "video/mpeg",
        Some("wmv") => "video/x-ms-wmv",
        Some("srt") => "application/x-subrip",
        Some("vtt") => "text/vtt",
        _ => "application/octet-stream",
    }
}

/// The byte range a `Range` header asks for in a file of `len` bytes, inclusive.
/// `Err` when it cannot be served (416).
fn range(header: Option<&HeaderValue>, len: u64) -> Result<Option<(u64, u64)>, ()> {
    let Some(value) = header.and_then(|h| h.to_str().ok()) else { return Ok(None) };
    let Some(spec) = value.trim().strip_prefix("bytes=") else { return Ok(None) };
    let first = spec.split(',').next().unwrap_or("").trim();
    let (start, end) = first.split_once('-').ok_or(())?;
    if len == 0 {
        return Err(());
    }
    let (start, end) = match (start.trim(), end.trim()) {
        ("", suffix) => {
            let suffix: u64 = suffix.parse().map_err(|_| ())?;
            (len.saturating_sub(suffix), len - 1)
        }
        (start, "") => (start.parse().map_err(|_| ())?, len - 1),
        (start, end) => (start.parse().map_err(|_| ())?, end.parse::<u64>().map_err(|_| ())?.min(len - 1)),
    };
    if start > end || start >= len {
        return Err(());
    }
    Ok(Some((start, end)))
}

/// Whether `ahead` seconds of a film of `len` bytes are enough for the player.
fn enough(ahead: f64, duration: f64, len: u64) -> bool {
    duration > 0.0 && ahead >= PLAYER_SECONDS && ahead * len as f64 / duration > PLAYER_BYTES
}

/// The app says how much film the player has in memory.
async fn buffered(State(app): State<Shared>, Path((hash, file)): Path<(String, i64)>, Query(report): Query<HashMap<String, f64>>) -> Json<Value> {
    let Some(torrent) = app.get(&hash.to_ascii_lowercase()) else { return Json(Value::Null) };
    let file = usize::try_from(file).unwrap_or_else(|_| main_file(&torrent.handle));
    let len = torrent.handle.with_metadata(|m| m.file_infos.get(file).map(|f| f.len)).ok().flatten().unwrap_or(0);
    let number = |name: &str| report.get(name).copied().unwrap_or(0.0);
    let hold = enough(number("ahead"), number("duration"), len);
    *torrent.hold.lock().unwrap() = hold.then(|| Instant::now() + HOLD);
    Json(json!({ "hold": hold }))
}

/// Whether the app itself reads (`ownUrl` in src/common/tvMedia.js), not the player.
fn is_own(query: Option<&str>) -> bool {
    query.is_some_and(|q| q.split('&').any(|pair| pair == "own=1"))
}

async fn stream(State(app): State<Shared>, method: Method, Path((hash, file)): Path<(String, i64)>, RawQuery(query): RawQuery, headers: HeaderMap) -> Response {
    let hash = hash.to_ascii_lowercase();
    if !valid_hash(&hash) {
        return StatusCode::NOT_FOUND.into_response();
    }
    // The app asks for file -1 when the source names none.
    match serve(&app, &hash, usize::try_from(file).ok(), method == Method::HEAD, is_own(query.as_deref()), &headers).await {
        Ok(response) => response,
        Err(e) => {
            eprintln!("[stream] {hash}/{file}: {e:#}");
            (StatusCode::BAD_GATEWAY, format!("{e:#}")).into_response()
        }
    }
}

async fn serve(app: &App, hash: &str, file: Option<usize>, head: bool, own: bool, headers: &HeaderMap) -> anyhow::Result<Response> {
    let (torrent, file) = app.torrent(hash, file).await?;
    let name = torrent
        .handle
        .with_metadata(|m| m.file_infos.get(file).map(|f| f.relative_filename.to_string_lossy().into_owned()))
        .ok()
        .flatten()
        .ok_or_else(|| anyhow::anyhow!("no file {file} in torrent"))?;
    let mut reader = torrent.handle.clone().stream(file)?;
    let len = reader.len();
    let response = Response::builder()
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_TYPE, mime(&name))
        .header(header::CACHE_CONTROL, "no-cache");
    let (response, start, end) = match range(headers.get(header::RANGE), len) {
        Err(()) => {
            return Ok(Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{len}"))
                .body(Body::empty())?)
        }
        Ok(Some((start, end))) => (
            response.status(StatusCode::PARTIAL_CONTENT).header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{len}")),
            start,
            end,
        ),
        Ok(None) => (response.status(StatusCode::OK), 0, len.saturating_sub(1)),
    };
    let count = if len == 0 { 0 } else { end - start + 1 };
    let response = response.header(header::CONTENT_LENGTH, count);
    if head || count == 0 {
        torrent.touch();
        return Ok(response.body(Body::empty())?);
    }
    reader.seek(SeekFrom::Start(start)).await?;
    eprintln!("[range] {}.. {start}-{end} of {len}", &hash[..8]);
    let base = torrent.handle.with_metadata(|m| m.file_infos.get(file).map(|f| f.offset_in_torrent)).ok().flatten().unwrap_or(0);
    let guard = Arc::new(Reader::new(torrent, base, start, own));
    let body = tokio_util::io::ReaderStream::with_capacity(reader.take(count), 64 * 1024).then(move |chunk| {
        let guard = guard.clone();
        async move {
            while !guard.own && guard.torrent.held() {
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            if let Ok(bytes) = &chunk {
                guard.sent(bytes.len() as u64);
            }
            chunk
        }
    });
    Ok(response.body(Body::from_stream(body))?)
}

/// The fields of the Stremio server's `stats.json` the TV app and core read.
/// IntroDB answers only its own site, so the app asks through here.
async fn introdb(Path((imdb, season, episode)): Path<(String, u32, u32)>) -> Response {
    let known = imdb.strip_prefix("tt").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    if !known {
        return StatusCode::NOT_FOUND.into_response();
    }
    let url = format!("https://api.introdb.app/segments?imdb_id={imdb}&season={season}&episode={episode}");
    let ask = async { reqwest::Client::new().get(url).timeout(Duration::from_secs(8)).send().await?.error_for_status()?.bytes().await };
    match ask.await {
        Ok(body) => ([(header::CONTENT_TYPE, "application/json")], body).into_response(),
        Err(_) => StatusCode::BAD_GATEWAY.into_response(),
    }
}

async fn stats(State(app): State<Shared>, Path((hash, file)): Path<(String, i64)>) -> Json<Value> {
    let hash = hash.to_ascii_lowercase();
    let file = usize::try_from(file).ok().or_else(|| app.get(&hash).map(|torrent| main_file(&torrent.handle)));
    Json(stats_of(&app, &hash, file))
}

/// `["hash", ...]` -> `{ "hash": seeders now }`.
async fn count_seeders(body: Bytes) -> Json<Value> {
    let mut hashes: Vec<String> = serde_json::from_slice(&body).unwrap_or_default();
    // Project Hail Mary has 318 sources; the ones left out kept the addon's old number.
    hashes.truncate(1000);
    Json(json!(seeders::count(&hashes, &TRACKERS).await))
}

async fn torrent_stats(State(app): State<Shared>, Path(hash): Path<String>) -> Json<Value> {
    Json(stats_of(&app, &hash.to_ascii_lowercase(), None))
}

fn stats_of(app: &App, hash: &str, file: Option<usize>) -> Value {
    let Some(torrent) = app.get(hash) else { return Value::Null };
    let stats = torrent.handle.stats();
    let live = stats.live.as_ref();
    let mib = |mbps: f64| (mbps * 1024.0 * 1024.0).round();
    let files: Vec<Value> = torrent
        .handle
        .with_metadata(|m| {
            m.file_infos
                .iter()
                .map(|f| {
                    let path = f.relative_filename.to_string_lossy().into_owned();
                    let name = path.rsplit(['/', '\\']).next().unwrap_or(&path).to_owned();
                    json!({ "path": path, "name": name, "length": f.len, "offset": f.offset_in_torrent })
                })
                .collect()
        })
        .unwrap_or_default();
    let stream = file.and_then(|i| files.get(i));
    json!({
        "infoHash": hash,
        "name": torrent.handle.name().unwrap_or_default(),
        "peers": live.map(|l| l.snapshot.peer_stats.live).unwrap_or(0),
        "unchoked": live.map(|l| l.snapshot.peer_stats.live).unwrap_or(0),
        "downloadSpeed": live.map(|l| mib(l.download_speed.mbps)).unwrap_or(0.0),
        "uploadSpeed": live.map(|l| mib(l.upload_speed.mbps)).unwrap_or(0.0),
        "downloaded": stats.progress_bytes,
        "uploaded": stats.uploaded_bytes,
        "files": files,
        "streamName": stream.map(|f| f["name"].clone()),
        "streamLen": stream.map(|f| f["length"].clone()),
        "streamProgress": if stats.total_bytes > 0 { stats.progress_bytes as f64 / stats.total_bytes as f64 } else { 0.0 },
        "swarmPaused": false,
        "sources": [],
        "selections": [],
        "wires": null,
        "opts": {},
    })
}

/// stremio-core announces a torrent with its trackers before playing it.
async fn create(State(app): State<Shared>, Path(hash): Path<String>, body: Bytes) -> Response {
    let hash = hash.to_ascii_lowercase();
    if !valid_hash(&hash) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let trackers: Vec<String> = body["peerSearch"]["sources"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|s| s.as_str()?.strip_prefix("tracker:").map(str::to_owned))
        .collect();
    if !trackers.is_empty() {
        app.announce.lock().unwrap().insert(hash.clone(), trackers);
    }
    Json(json!({ "infoHash": hash })).into_response()
}

async fn settings(State(app): State<Shared>) -> Json<Value> {
    let cache = app.cache.to_string_lossy();
    Json(json!({
        "options": [],
        "values": {
            "serverVersion": format!("tv-{}", env!("CARGO_PKG_VERSION")),
            "appPath": cache,
            "cacheRoot": cache,
            "cacheSize": null,
            "remoteHttps": "",
            "localAddonEnabled": false,
            "transcodeProfile": null,
            "allTranscodeProfiles": [],
            "proxyStreamsEnabled": false,
            "btMaxConnections": 35,
            "btHandshakeTimeout": 20000,
            "btRequestTimeout": 4000,
            "btDownloadSpeedSoftLimit": 2621440,
            "btDownloadSpeedHardLimit": 3670016,
            "btMinPeersForStable": 5,
        },
        "baseUrl": app.base_url,
    }))
}

async fn ok() -> Json<Value> {
    Json(json!({ "success": true }))
}

/// Lets the app (another origin) call the server.
async fn cors(request: axum::extract::Request, next: axum::middleware::Next) -> Response {
    if request.method() == Method::OPTIONS {
        return Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, POST, OPTIONS")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "*")
            .header(header::ACCESS_CONTROL_MAX_AGE, "86400")
            .body(Body::empty())
            .unwrap();
    }
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    headers.insert(header::ACCESS_CONTROL_EXPOSE_HEADERS, HeaderValue::from_static("Content-Range, Content-Length, Accept-Ranges"));
    response
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    if std::env::var_os("RUST_LOG").is_some() {
        tracing_subscriber::fmt().with_env_filter(tracing_subscriber::EnvFilter::from_default_env()).with_writer(std::io::stderr).init();
    }
    let cache = std::env::args().nth(1).map(PathBuf::from).unwrap_or_else(|| std::env::temp_dir().join("stremio-tv-server"));
    // Torrents are a per-playback cache: anything here is from a run that did not end normally.
    let _ = std::fs::remove_dir_all(&cache);
    std::fs::create_dir_all(&cache)?;
    let budget = cache_budget(&cache);
    eprintln!("cache budget {} MB, {} MB free", budget / 1_000_000, free_space(&cache).unwrap_or(0) / 1_000_000);
    let listen = std::env::var("TV_SERVER_LISTEN").unwrap_or_else(|_| "127.0.0.1:11470".into());
    let idle = Duration::from_secs(std::env::var("TV_SERVER_IDLE_SECS").ok().and_then(|s| s.parse().ok()).unwrap_or(180));
    let session = Session::new_with_opts(
        cache.clone(),
        SessionOptions {
            // The DHT routing table is kept next to the cache (which is wiped), so a
            // later start finds peers without bootstrapping the DHT from scratch.
            dht_config: cache.parent().map(|dir| librqbit::dht::PersistentDhtConfig {
                config_filename: Some(dir.join("dht.json")),
                ..Default::default()
            }),
            fastresume: false,
            listen_port_range: Some(42000..42100),
            // Most addresses from trackers and the DHT never answer; giving up on
            // them after 3 s (default 10 s) frees connection slots for the ones
            // that do, so the first useful peers arrive sooner.
            peer_opts: Some(librqbit::PeerConnectionOptions {
                connect_timeout: Some(Duration::from_secs(3)),
                ..Default::default()
            }),
            enable_upnp_port_forwarding: false,
            ..Default::default()
        },
    )
    .await?;
    let listener = tokio::net::TcpListener::bind(&listen).await?;
    let port = listener.local_addr()?.port();
    let app: Shared = Arc::new(App {
        session,
        torrents: Mutex::new(HashMap::new()),
        announce: Mutex::new(HashMap::new()),
        adding: tokio::sync::Mutex::new(()),
        cache,
        base_url: format!("http://127.0.0.1:{port}"),
    });
    // Started by the app's webOS service: when webOS ends that service, this
    // process is left to init (parent 1) and should not keep the TV's memory.
    #[cfg(unix)]
    if std::env::var_os("TV_SERVER_EXIT_WITH_PARENT").is_some() {
        tokio::spawn(async {
            loop {
                tokio::time::sleep(Duration::from_secs(5)).await;
                if std::os::unix::process::parent_id() == 1 {
                    eprintln!("parent gone, exiting");
                    std::process::exit(0);
                }
            }
        });
    }
    // Diagnostics: every 2 s, the bytes each live peer delivered in that time.
    if std::env::var_os("TV_SERVER_TRACE").is_some() {
        let watched = app.clone();
        tokio::spawn(async move {
            let mut before: HashMap<String, u64> = HashMap::new();
            loop {
                tokio::time::sleep(Duration::from_secs(2)).await;
                let torrents: Vec<Arc<Torrent>> = watched.torrents.lock().unwrap().values().cloned().collect();
                for torrent in torrents {
                    let Some(live) = torrent.handle.live() else { continue };
                    let all = live.per_peer_stats_snapshot(librqbit::PeerStatsFilter {
                        state: librqbit::PeerStatsFilterState::All,
                    });
                    let mut states: HashMap<&str, usize> = HashMap::new();
                    let mut rates: HashMap<String, u64> = HashMap::new();
                    for (addr, peer) in &all.peers {
                        *states.entry(peer.state).or_default() += 1;
                        let now = peer.counters.fetched_bytes;
                        let delta = now.saturating_sub(*before.get(addr).unwrap_or(&now));
                        before.insert(addr.clone(), now);
                        rates.insert(addr.clone(), delta / 2 / 1024);
                    }
                    // KB/s, C if it chokes us, pending requests and their pieces.
                    let mut peers: Vec<(u64, String)> = live
                        .debug_live_peers()
                        .into_iter()
                        .map(|(addr, choked, pending, _pieces)| {
                            let rate = rates.get(&addr).copied().unwrap_or(0);
                            (rate, format!("{rate}{}/{pending}@{addr}", if choked { "C" } else { "" }))
                        })
                        .collect();
                    peers.sort_by(|a, b| b.0.cmp(&a.0));
                    let peers: Vec<String> = peers.into_iter().map(|(_, s)| s).collect();
                    eprintln!("[peers] {states:?} {}", peers.join(" "));
                }
            }
        });
    }
    let keeper = app.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(5)).await;
            keeper.keep_disk(budget);
        }
    });
    let dropper = app.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            let dropper = dropper.clone();
            let _ = tokio::task::spawn_blocking(move || dropper.drop_cached()).await;
        }
    });
    let sweeper = app.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(5)).await;
            sweeper.sweep(idle).await;
        }
    });
    let router = Router::new()
        .route("/settings", get(settings).post(ok))
        .route("/network-info", get(|| async { Json(json!({ "availableInterfaces": [] })) }))
        .route("/device-info", get(|| async { Json(json!({ "availableHardwareAccelerations": [] })) }))
        .route("/casting", get(|| async { Json(json!([])) }))
        .route("/heartbeat", get(ok))
        .route("/seeders", post(count_seeders))
        .route("/introdb/{imdb}/{season}/{episode}", get(introdb))
        .route("/{hash}/create", post(create))
        .route("/{hash}/stats.json", get(torrent_stats))
        .route("/{hash}/{file}", get(stream))
        .route("/{hash}/{file}/stats.json", get(stats))
        .route("/{hash}/{file}/buffered", get(buffered))
        .layer(axum::middleware::from_fn(cors))
        .with_state(app);
    eprintln!("stremio-tv-server {} on http://{listen}", env!("CARGO_PKG_VERSION"));
    axum::serve(listener, router).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn main_file_is_the_largest_video() {
        assert_eq!(largest_video([("Film/readme.txt", 10), ("Film/film.mkv", 900), ("Film/sample.mkv", 20)].into_iter()), 1);
        assert_eq!(largest_video([("extras.iso", 5000), ("film.mp4", 900)].into_iter()), 1);
        assert_eq!(largest_video([("a.bin", 5), ("b.bin", 9)].into_iter()), 1);
        assert_eq!(largest_video(std::iter::empty()), 0);
    }

    #[test]
    fn ranges() {
        let v = |s: &'static str| HeaderValue::from_static(s);
        assert_eq!(range(None, 100), Ok(None));
        assert_eq!(range(Some(&v("bytes=0-")), 100), Ok(Some((0, 99))));
        assert_eq!(range(Some(&v("bytes=10-19")), 100), Ok(Some((10, 19))));
        assert_eq!(range(Some(&v("bytes=90-500")), 100), Ok(Some((90, 99))));
        assert_eq!(range(Some(&v("bytes=-10")), 100), Ok(Some((90, 99))));
        assert_eq!(range(Some(&v("bytes=100-")), 100), Err(()));
        assert_eq!(range(Some(&v("bytes=5-2")), 100), Err(()));
    }

    #[test]
    fn player_memory() {
        // 26 GB in 95 min: about 9 s. 5 GB: never held in the player's own 30 s.
        assert!(!enough(8.0, 5712.0, 26_030_000_000));
        assert!(enough(9.0, 5712.0, 26_030_000_000));
        assert!(!enough(7.9, 600.0, 26_030_000_000));
        assert!(!enough(30.0, 5712.0, 5_000_000_000));
        assert!(!enough(30.0, 0.0, 5_000_000_000));
    }

    #[test]
    fn own_readers() {
        assert!(is_own(Some("own=1")));
        assert!(is_own(Some("tr=a&own=1")));
        assert!(!is_own(Some("own=10")));
        assert!(!is_own(None));
    }

    #[test]
    fn hashes_and_types() {
        assert!(valid_hash("6a24e260ee9c435854793bed122fde3f44444193"));
        assert!(!valid_hash("tracks"));
        assert_eq!(mime("a/B.MKV"), "video/x-matroska");
        assert_eq!(mime("x.mp4"), "video/mp4");
    }
}
