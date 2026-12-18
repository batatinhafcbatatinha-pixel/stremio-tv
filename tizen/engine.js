// Tizen Web Services run Node. Keep both metadata and verified pieces off disk.
const torrentStream = require('torrent-stream');

const MiB = 1024 * 1024;

function openTorrent(hash, trackers, discover = true) {
    const cache = new Map();
    let bytes = 0;
    const engine = torrentStream('magnet:?xt=urn:btih:' + hash, {
        dht: discover, tracker: discover, connections: 25, uploads: false, verify: false, memoryOnly: true,
        trackers: trackers.concat(['udp://tracker.opentrackr.org:1337/announce', 'udp://tracker.torrent.eu.org:451/announce']),
        storage: (chunkLength) => ({
            chunkLength,
            put(index, data, done) {
                cache.set(index, data);
                bytes += data.length;
                for (const [key, piece] of cache) {
                    if (bytes <= 32 * MiB) break;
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
    return engine;
}

// A full-file selection would keep downloading even with a paused player.
// Request successive windows, respecting HTTP backpressure between them.
function streamFile(file, start, end, res) {
    let reader;
    const next = () => {
        if (start > end) return res.end();
        const last = Math.min(end, start + 8 * MiB - 1);
        reader = file.createReadStream({ start, end: last });
        start = last + 1;
        reader.on('error', () => res.destroy());
        reader.once('end', next);
        reader.pipe(res, { end: false });
    };
    res.once('close', () => {
        reader.removeListener('end', next);
        reader.destroy();
    });
    next();
}

module.exports = { openTorrent, streamFile };
