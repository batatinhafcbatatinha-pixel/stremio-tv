// Tizen Web Services run Node. Keep both metadata and verified pieces off disk.
const torrentStream = require('torrent-stream');

const { defaultMiB } = require('./cache.json');
const MiB = 1024 * 1024;

// A piece the cache must not drop: one a reader or the lookahead still wants,
// or an end of the file being played. The demuxer reads the container header
// and index (MKV cues, a trailing MP4 moov) on every open and seek, so losing
// them made a reopen wait for the swarm twice before the first frame. The
// ends are kept only while both fit in a quarter of the budget.
function keeps(engine, index) {
    if (engine.selection.some((s) => index >= s.from && index <= s.to)) return true;
    const ends = engine.pinned;
    if (!ends || (index !== ends[0] && index !== ends[1])) return false;
    return 2 * engine.torrent.pieceLength <= engine.cacheMiB * MiB / 4;
}

function pinEnds(engine, file) {
    const size = engine.torrent.pieceLength;
    const first = Math.floor(file.offset / size);
    const last = Math.floor((file.offset + Math.max(0, file.length - 1)) / size);
    if (engine.pinned && engine.pinned[0] === first && engine.pinned[1] === last) return;
    engine.pinned = [first, last];
    // Matroska keeps its cues (the seek index) at the end, read right after
    // the header and before the seek to a resume point. Ask for that piece
    // with the header, below the reader's priority, not one round later.
    if (last > first && /\.(mkv|webm)$/i.test(file.name || '')) engine.select(last, last, false);
}

// Metadata of the last torrents opened. The engine is dropped after 3 idle
// minutes; opening the title again then starts on its pieces at once instead
// of first fetching the metadata from peers (ut_metadata).
const known = new Map();
const KNOWN = 4;
function remember(hash, torrent) {
    known.delete(hash);
    known.set(hash, torrent);
    while (known.size > KNOWN) known.delete(known.keys().next().value);
}

function openTorrent(hash, trackers, discover = true) {
    const cache = new Map();
    let bytes = 0;
    // uploads: a few unchoke slots. With none, leechers that choke by
    // tit-for-tat only send through their optimistic slot; three slots go
    // to the peers we download from fastest (torrent-stream's rechoke), so
    // the upload stays a small share of the line. Peers asking for a piece
    // the cache dropped get no answer (get fails, the wire drops it).
    const engine = torrentStream(known.get(hash) || 'magnet:?xt=urn:btih:' + hash, {
        dht: discover, tracker: discover, connections: 40, timeout: 12000, uploads: 3, verify: false, memoryOnly: true,
        trackers: trackers.concat(['udp://tracker.opentrackr.org:1337/announce', 'udp://tracker.torrent.eu.org:451/announce']),
        storage: (chunkLength) => ({
            chunkLength,
            put(index, data, done) {
                cache.set(index, data);
                bytes += data.length;
                for (const [key, piece] of cache) {
                    if (bytes <= engine.cacheMiB * MiB) break;
                    if (keeps(engine, key)) continue;
                    engine.forget(key);
                    cache.delete(key);
                    bytes -= piece.length;
                }
                process.nextTick(done);
            },
            get(index, opts, done) {
                const data = cache.get(index);
                if (!data) return process.nextTick(done, new Error('Piece evicted'));
                const start = opts && opts.offset || 0;
                process.nextTick(done, null, opts && opts.length ? data.slice(start, start + opts.length) : data);
            },
            close(done) {
                cache.clear();
                if (done) process.nextTick(done);
            },
        }),
    });
    engine.cacheMiB = defaultMiB;
    engine.once('ready', () => remember(hash, engine.torrent));
    return engine;
}

// A full-file selection would keep downloading even with a paused player.
// Request successive windows, respecting HTTP backpressure between them.
function streamFile(file, start, end, res, engine) {
    pinEnds(engine, file);
    let reader;
    let closed = false;
    let cancelAhead;
    const clearAhead = () => {
        if (cancelAhead) cancelAhead();
        cancelAhead = null;
    };
    const next = () => {
        clearAhead();
        if (closed) return;
        if (start > end) return res.end();
        const last = Math.min(end, start + 8 * MiB - 1);
        reader = file.createReadStream({ start, end: last });
        start = last + 1;
        reader.on('error', () => res.destroy());
        reader.once('end', next);
        // Large torrents can have a single piece per window. Queue the
        // next window immediately, below the active reader's priority.
        if (start <= end) {
            const size = engine.torrent.pieceLength;
            const from = Math.ceil((file.offset + start) / size);
            const ahead = (engine.cacheMiB || defaultMiB) * MiB / 4;
            const to = Math.floor((file.offset + Math.min(end, start + ahead - 1)) / size);
            if (from <= to) {
                const notify = () => {};
                cancelAhead = () => engine.deselect(from, to, false, notify);
                engine.select(from, to, false, notify);
            }
        }
        reader.pipe(res, { end: false });
    };
    res.once('close', () => {
        closed = true;
        clearAhead();
        reader.removeListener('end', next);
        reader.destroy();
    });
    next();
}

module.exports = { openTorrent, streamFile, keeps };
