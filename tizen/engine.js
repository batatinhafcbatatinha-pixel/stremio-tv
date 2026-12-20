// Tizen Web Services run Node. Keep both metadata and verified pieces off disk.
const torrentStream = require('torrent-stream');

const { defaultMiB } = require('./cache.json');
const MiB = 1024 * 1024;

function openTorrent(hash, trackers, discover = true) {
    const cache = new Map();
    let bytes = 0;
    const engine = torrentStream('magnet:?xt=urn:btih:' + hash, {
        dht: discover, tracker: discover, connections: 40, timeout: 12000, uploads: false, verify: false, memoryOnly: true,
        trackers: trackers.concat(['udp://tracker.opentrackr.org:1337/announce', 'udp://tracker.torrent.eu.org:451/announce']),
        storage: (chunkLength) => ({
            chunkLength,
            put(index, data, done) {
                cache.set(index, data);
                bytes += data.length;
                for (const [key, piece] of cache) {
                    if (bytes <= engine.cacheMiB * MiB) break;
                    if (engine.selection.some((s) => key >= s.from && key <= s.to)) continue;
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
    return engine;
}

// A full-file selection would keep downloading even with a paused player.
// Request successive windows, respecting HTTP backpressure between them.
function streamFile(file, start, end, res, engine) {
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

module.exports = { openTorrent, streamFile };
