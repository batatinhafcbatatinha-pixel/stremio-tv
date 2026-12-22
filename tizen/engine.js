// Tizen Web Services run Node. Keep both metadata and verified pieces off disk.
const torrentStream = require('torrent-stream');

const { defaultMiB } = require('./cache.json');
const { readIndex, offsetAt } = require('./seekIndex');
const MiB = 1024 * 1024;

// A piece the cache must not drop: one a reader or the lookahead still wants,
// or an end of the file being played. The demuxer reads the container header
// and index (MKV cues, a trailing MP4 moov) on every open and seek, so losing
// them made a reopen wait for the swarm twice before the first frame. The
// ends are kept whole only while both fit in a quarter of the budget.
function keeps(engine, index) {
    if (engine.selection.some((s) => index >= s.from && index <= s.to)) return true;
    const ends = engine.pinned;
    if (!ends || (index !== ends[0] && index !== ends[1])) return false;
    return 2 * engine.torrent.pieceLength <= engine.cacheMiB * MiB / 4;
}

// Bigger pieces (8 MiB on Dune) are dropped but for this much of the file's
// start and end: without them a reopen waited for the swarm twice.
const END_BYTES = 2 * MiB;
function endOf(engine, index) {
    const ends = engine.pinned;
    if (!ends || (index !== ends[0] && index !== ends[1])) return null;
    const start = engine.film.offset - index * engine.torrent.pieceLength;
    if (index === ends[0]) return [start, start + END_BYTES];
    const end = start + engine.film.length;
    return [Math.max(0, end - END_BYTES), end];
}

function pinEnds(engine, file) {
    const size = engine.torrent.pieceLength;
    const first = Math.floor(file.offset / size);
    const last = Math.floor((file.offset + Math.max(0, file.length - 1)) / size);
    if (engine.pinned && engine.pinned[0] === first && engine.pinned[1] === last) return;
    engine.pinned = [first, last];
    engine.film = { offset: file.offset, length: file.length };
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

// A weak swarm can choke the TV for minutes while peers stay connected
// (rounds 3 and 4 on the Samsung: unchoked 0 of 25 peers, 0 Mbps, and the
// player gave up). Trackers and the DHT are only asked again every 15 min;
// after STARVED_MS with no peer sending they are asked now, at most once
// per REFRESH_MS, so new peers (with free slots) join.
const STARVED_MS = 20000;
const REFRESH_MS = 60000;
// The first announce gets 50 addresses per tracker, most of them dead.
const NUM_WANT = 200;
function askPeers(engine) {
    const discovery = engine.discovery;
    try {
        if (discovery.tracker && typeof discovery.tracker.update === 'function') discovery.tracker.update({ numwant: NUM_WANT });
    } catch (_) { /* tracker gone */ }
    try {
        if (discovery.dht && typeof discovery.dht.lookup === 'function') discovery.dht.lookup(engine.infoHash);
    } catch (_) { /* DHT gone */ }
}

// The swarm forgets an address after one failed dial of 3 s, also of a peer
// that was only full then, and nobody gives it again for 15 min: Dune stayed
// at 16 peers, with room for 100. While someone reads and few are connected,
// the known addresses are dialed again, some at a time, and more are asked
// for once.
const REDIAL_MS = 15000;
const REDIAL_COUNT = 50;
const ENOUGH_PEERS = 40;
const KNOWN_PEERS = 1000;
function redial(engine) {
    const addresses = new Set();
    let asked = false;
    engine.on('peer', (addr) => {
        if (addresses.size < KNOWN_PEERS) addresses.add(addr);
    });
    // Sent bad data: by IP, as the engine blocks it.
    engine.on('blocking', (addr) => {
        const ip = addr.split(':')[0];
        addresses.forEach((other) => {
            if (other.split(':')[0] === ip) addresses.delete(other);
        });
    });
    const timer = setInterval(() => {
        const { swarm } = engine;
        if (!engine.torrent || !engine.selection.length) return;
        if (swarm.wires.length >= ENOUGH_PEERS || swarm.queued) return;
        if (!asked && engine.discovery) {
            asked = true;
            askPeers(engine);
        }
        const count = Math.min(REDIAL_COUNT, swarm.size - swarm.connections.length);
        // Oldest first, then to the end of the line. Those connected or
        // waiting to be dialed are skipped by the swarm.
        Array.from(addresses).slice(0, Math.max(0, count)).forEach((addr) => {
            addresses.delete(addr);
            addresses.add(addr);
            engine.connect(addr);
        });
    }, REDIAL_MS);
    if (timer.unref) timer.unref();
    const destroy = engine.destroy;
    engine.destroy = function () {
        clearInterval(timer);
        return destroy.apply(this, arguments);
    };
}

function watchStarvation(engine, now = Date.now) {
    let since = 0;
    let last = 0;
    const timer = setInterval(() => {
        const discovery = engine.discovery;
        if (!discovery || !engine.torrent) return;
        if (engine.swarm.wires.some((wire) => !wire.peerChoking)) {
            since = 0;
            return;
        }
        const time = now();
        if (!since) since = time;
        if (time - since < STARVED_MS || time - last < REFRESH_MS) return;
        last = time;
        engine.emit('starved');
        askPeers(engine);
    }, 5000);
    if (timer.unref) timer.unref();
    const destroy = engine.destroy;
    engine.destroy = function () {
        clearInterval(timer);
        return destroy.apply(this, arguments);
    };
}

function openTorrent(hash, trackers, discover = true) {
    const cache = new Map();
    let bytes = 0;
    // uploads: false. Three unchoke slots were tried (round 3 on the
    // Samsung): 0 bytes went out in a whole session. The rechoke works (a
    // local leecher gets the pieces after 10 s), but the TV keeps only 48 MiB
    // and the swarms of big files are mostly seeders, so no peer wants them.
    // connections: also counts the ones still dialing, and most addresses
    // trackers and the DHT give are dead (3 s each). With 40, going through
    // 400 of them took 40 s on Dune (round 5).
    const engine = torrentStream(known.get(hash) || 'magnet:?xt=urn:btih:' + hash, {
        dht: discover, tracker: discover, connections: 100, timeout: 12000, uploads: false, verify: false, memoryOnly: true, stayInterested: true,
        trackers: trackers.concat(['udp://tracker.opentrackr.org:1337/announce', 'udp://tracker.torrent.eu.org:451/announce']),
        storage: (chunkLength) => ({
            chunkLength,
            put(index, data, done) {
                cache.set(index, data);
                bytes += data.length;
                for (const [key, piece] of cache) {
                    if (bytes <= engine.cacheMiB * MiB) break;
                    if (keeps(engine, key)) continue;
                    const end = endOf(engine, key);
                    // A short last piece is all end.
                    if (end && end[0] === 0 && end[1] >= piece.length) continue;
                    if (end) engine.forget(key, piece, end[0], end[1]);
                    else engine.forget(key);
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
    if (discover) {
        watchStarvation(engine);
        redial(engine);
    }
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

function readBytes(file, start, length) {
    return new Promise((resolve, reject) => {
        const parts = [];
        const stream = file.createReadStream({ start, end: Math.min(file.length, start + length) - 1 });
        stream.on('data', (data) => parts.push(data));
        stream.once('error', reject);
        stream.once('end', () => resolve(Buffer.concat(parts)));
    });
}

// Read once, as the film opens: the player is bringing the same bytes then.
// Left for the first seek it waited for them again (11.7 s).
function seekIndexOf(engine, file) {
    if (!engine.seekIndex || engine.seekIndex.file !== file) {
        const current = engine.seekIndex = { file, read: readIndex(file.length, (start, length) => readBytes(file, start, length)) };
        current.read.catch(() => { if (engine.seekIndex === current) engine.seekIndex = null; });
    }
    return engine.seekIndex.read;
}

// The place a seek goes to, fetched before the player asks for it. AVPlay
// starts again once the first of it is here: `ready` tells when.
const AHEAD_BYTES = 8 * MiB;
// Three seconds of the film: all of 2 MiB took 3-7 s on a light episode.
const READY_BYTES = 2 * MiB;
const READY_LEAST = 768 * 1024;
const READY_S = 3;
const AHEAD_MS = 20000;
function prepareSeek(engine, file, time) {
    if (engine.preparing) engine.preparing.cancel();
    let cancelled = false;
    let stop = () => {};
    const current = engine.preparing = { cancel() {
        cancelled = true;
        stop();
        if (engine.preparing === current) engine.preparing = null;
    } };
    pinEnds(engine, file);
    return seekIndexOf(engine, file).then((index) => new Promise((resolve) => {
        if (!index || cancelled) return resolve(false);
        const start = offsetAt(index, time);
        if (!(start < file.length)) return resolve(false);
        const seconds = index.times[index.times.length - 1] / 1000;
        const enough = Math.min(READY_BYTES, Math.max(READY_LEAST, seconds > 0 ? file.length / seconds * READY_S : READY_BYTES));
        engine.prepared = { at: Date.now(), time, start };
        const end = Math.min(file.length, start + AHEAD_BYTES) - 1;
        const size = engine.torrent.pieceLength;
        const from = Math.floor((file.offset + start) / size);
        const to = Math.floor((file.offset + Math.min(end, start + enough)) / size);
        // Above the window of the paused player.
        const notify = () => {};
        engine.select(from, to, 2, notify);
        const reader = file.createReadStream({ start, end });
        const timer = setTimeout(current.cancel, AHEAD_MS);
        let received = 0;
        stop = () => {
            stop = () => {};
            clearTimeout(timer);
            engine.deselect(from, to, 2, notify);
            reader.destroy();
            resolve(received >= Math.min(enough, end - start + 1));
        };
        reader.on('data', (data) => {
            received += data.length;
            if (received >= enough) resolve(true);
        });
        reader.once('error', () => current.cancel());
        reader.once('end', () => current.cancel());
    }));
}

module.exports = { openTorrent, streamFile, prepareSeek, seekIndexOf, keeps, endOf, watchStarvation, redial };
