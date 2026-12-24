// Entry point of the Samsung Web Service. Only one active torrent per TV.
const http = require('http');
const https = require('https');
// Tizen 3 ships Node 4.4, where Buffer inherits an incompatible TypedArray.from.
if (!Buffer.alloc) {
    Object.defineProperty(Buffer, 'from', { value(data, encoding) {
        if (typeof data === 'number') throw new TypeError('Expected buffer data');
        return new Buffer(data, encoding);
    } });
    Buffer.alloc = (size, fill) => new Buffer(size).fill(fill || 0);
    Buffer.allocUnsafe = (size) => new Buffer(size);
}
const { openTorrent, streamFile, prepareSeek, seekIndexOf } = require('./engine');

const { choices, defaultMiB } = require('./cache.json');
const settings = {
    baseUrl: 'http://127.0.0.1:11470',
    options: [],
    values: {
        serverVersion: 'tv-tizen-0.3.0', appPath: 'memory', cacheRoot: 'memory', cacheSize: null,
        remoteHttps: '', localAddonEnabled: false, transcodeProfile: null, allTranscodeProfiles: [],
        proxyStreamsEnabled: false, btMaxConnections: 100, btHandshakeTimeout: 20000,
        btRequestTimeout: 12000, btDownloadSpeedSoftLimit: 2621440, btDownloadSpeedHardLimit: 3670016,
        btMinPeersForStable: 5,
    },
};

function stats(engine, index) {
    if (!engine || !engine.torrent) return null;
    const { swarm, torrent, files } = engine;
    const file = files[index];
    return {
        infoHash: engine.infoHash, name: torrent.name, peers: swarm.wires.length,
        unchoked: swarm.wires.filter((wire) => !wire.peerChoking).length,
        downloadSpeed: swarm.downloadSpeed(), uploadSpeed: swarm.uploadSpeed(),
        downloaded: swarm.downloaded, uploaded: swarm.uploaded,
        files: files.map(({ path, name, length, offset }) => ({ path, name, length, offset })),
        streamName: file ? file.name : null, streamLen: file ? file.length : null,
        streamProgress: Math.min(1, swarm.downloaded / torrent.length),
        swarmPaused: false, sources: [], selections: [], wires: null, opts: {},
        reads: engine.reads || [], prepared: engine.prepared || null,
    };
}

// Node 4 does not return the response from writeHead.
function reply(res, code, headers, body) {
    res.writeHead(code, headers || {});
    res.end(body);
}

function serve(req, res, file, engine) {
    if (!file) return reply(res, 404);
    const size = file.length;
    let start = 0;
    let end = size - 1;
    const range = req.headers.range;
    if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (match && match[1]) {
            start = Number(match[1]);
            if (match[2]) end = Math.min(end, Number(match[2]));
        } else if (match) start = Math.max(0, size - Number(match[2]));
        if (!match || start > end) return reply(res, 416, { 'Content-Range': 'bytes */' + size });
        res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
    }
    const types = { mp4: 'video/mp4', m4v: 'video/mp4', mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo', ts: 'video/mp2t' };
    res.writeHead(range ? 206 : 200, {
        'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-cache',
        'Content-Type': types[file.name.split('.').pop().toLowerCase()] || 'application/octet-stream',
    });
    if (req.method === 'HEAD' || !size) return res.end();
    // The last places asked for, in stats.json: what a slow seek waits on.
    const read = { at: Date.now(), start, first: null };
    engine.reads = (engine.reads || []).slice(-7).concat(read);
    const write = res.write;
    res.write = function () {
        if (read.first === null) read.first = Date.now() - read.at;
        return write.apply(res, arguments);
    };
    streamFile(file, start, end, res, engine);
    if (/\.(mkv|webm|mp4|m4v)$/i.test(file.name)) seekIndexOf(engine, file).catch(() => {});
}

// A torrent nobody reads is kept this long: its peers, cache and metadata
// make a reopen take seconds. At 3 min, a reopen after a short break started
// cold (139.7 s on a weak swarm, round 3); the PC keeps it and took 3.4 s.
const ENGINE_IDLE_MS = 10 * 60 * 1000;

function createServer(open = openTorrent) {
    let engine;
    let cacheMiB = defaultMiB;
    let announced;
    let lastUse = Date.now();
    let lastProbe = lastUse;
    const clients = new Set();
    // The app's own readers (scenes, voices, faces: ?own=1), apart from the player.
    const helpers = new Set();
    function reset() {
        const previous = engine;
        engine = null;
        [clients, helpers].forEach((open) => {
            open.forEach((res) => res.destroy());
            open.clear();
        });
        if (previous) previous.destroy();
    }
    function use(hash) {
        // Not dropped as idle between /create and the player's first request.
        lastUse = Date.now();
        if (engine && engine.infoHash === hash) return engine;
        reset();
        engine = open(hash, announced && announced.hash === hash ? announced.trackers : []);
        engine.cacheMiB = cacheMiB;
        engine.on('error', function () { if (this === engine) reset(); });
        return engine;
    }
    const server = http.createServer((req, res) => {
        const path = req.url.split('?')[0];
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
        if (req.method === 'OPTIONS') return reply(res, 204);
        const json = (value) => reply(res, 200, { 'Content-Type': 'application/json' }, JSON.stringify(value));
        const ok = () => json({ success: true });
        if (path === '/settings') {
            lastProbe = Date.now();
            return req.method === 'POST' ? ok() : json({ ...settings, values: { ...settings.values, tvCacheMiB: cacheMiB, tvLastError: lastError } });
        }
        if (path === '/tv-cache') return json({ cacheMiB });
        const budget = /^\/tv-cache\/([0-9]{2})$/.exec(path);
        if (budget && choices.indexOf(Number(budget[1])) !== -1 && req.method === 'POST') {
            cacheMiB = Number(budget[1]);
            if (engine) engine.cacheMiB = cacheMiB;
            return json({ cacheMiB });
        }
        if (path === '/network-info') return json({ availableInterfaces: [] });
        if (path === '/device-info') return json({ availableHardwareAccelerations: [] });
        if (path === '/casting') return json([]);
        if (path === '/heartbeat') return ok();
        if (path === '/release' && req.method === 'POST') {
            reset();
            announced = null;
            lastProbe = 0;
            return ok();
        }
        // IntroDB answers only its own site, so the app asks through here.
        const introdb = /^\/introdb\/(tt\d+)\/(\d+)\/(\d+)$/.exec(path);
        if (introdb) {
            const ask = https.get(`https://api.introdb.app/segments?imdb_id=${introdb[1]}&season=${introdb[2]}&episode=${introdb[3]}`, (answer) => {
                res.writeHead(answer.statusCode, { 'Content-Type': 'application/json' });
                answer.pipe(res);
            });
            ask.setTimeout(8000, () => ask.abort());
            return ask.on('error', () => (res.headersSent ? res.end() : reply(res, 502)));
        }
        const match = /^\/([a-f0-9]{40})\/(?:(\d+)\/)?(create|stats\.json|seek|\d+)$/i.exec(path);
        if (!match) return reply(res, 404);
        const [, id, index, action] = match;
        const hash = id.toLowerCase();
        if (action === 'create' && req.method === 'POST') {
            let body = '';
            req.setEncoding('utf8');
            req.on('data', (data) => {
                body += data;
                if (body.length > 65536) req.socket.destroy();
            });
            return req.on('end', () => {
                let sources;
                try { sources = JSON.parse(body).peerSearch.sources; } catch (_) { sources = []; }
                const trackers = (Array.isArray(sources) ? sources : [])
                    .filter((s) => typeof s === 'string' && /^tracker:(udp|https?):\/\//.test(s))
                    .slice(0, 20).map((s) => s.slice(8));
                announced = { hash, trackers };
                // The player asks for the file only after this answer and
                // its own setup: peers and metadata are looked for meanwhile.
                use(hash);
                json({ infoHash: hash });
            });
        }
        if (action === 'stats.json') return json(stats(engine && engine.infoHash === hash ? engine : null, index));
        if (action === 'seek' && index) {
            // Only the torrent in use: a late request must not replace it.
            const active = engine && engine.infoHash === hash ? engine : null;
            const time = Number((/[?&]time=(\d+)/.exec(req.url) || [])[1]);
            if (!active || !(time >= 0)) return json({ ready: false });
            lastUse = Date.now();
            const prepare = () => {
                const file = active.files[Number(index)];
                if (!file || active !== engine) return json({ ready: false });
                prepareSeek(active, file, time).then((ready) => json({ ready }), () => json({ ready: false }));
            };
            if (active.torrent) prepare();
            else active.once('ready', prepare);
            return;
        }
        if (index || action === 'create' || action === 'seek' || !/^(GET|HEAD)$/.test(req.method)) return reply(res, 404);
        const current = use(hash);
        // AVPlay reads one range at a time; a 5th open request means it gave
        // up on an old one without closing it (a stall on a weak swarm). A 503
        // there can end the playback ("Stream failed to load" on a reopen in
        // round 3), so the oldest is dropped instead.
        // The app's own readers never take the player's place.
        const own = /[?&]own=1/.test(req.url);
        const open = own ? helpers : clients;
        if (open.size >= (own ? 8 : 4)) {
            const oldest = open.values().next().value;
            open.delete(oldest);
            oldest.destroy();
        }
        const ready = () => serve(req, res, current.files[Number(action)], current);
        open.add(res);
        const cleanup = () => {
            current.removeListener('ready', ready);
            open.delete(res);
            lastUse = Date.now();
        };
        res.once('close', cleanup);
        res.once('finish', cleanup);
        if (current.torrent) ready();
        else current.once('ready', ready);
    });
    const timer = setInterval(() => {
        if (clients.size || helpers.size) return;
        if (engine && Date.now() - lastUse > ENGINE_IDLE_MS) reset();
        // Allow a quick switch back to TV, then free the Node process.
        if (!engine && Date.now() - lastProbe > 180000 && typeof tizen !== 'undefined') {
            tizen.application.getCurrentApplication().exit();
        }
    }, 30000);
    server.release = reset;
    server.once('close', () => {
        clearInterval(timer);
        reset();
    });
    return server;
}

// A bad peer or a connection dropped halfway must not end the film: the error
// is kept for /settings instead of ending the process.
let lastError = null;
const keepError = (error) => {
    lastError = new Date().toISOString() + ' ' + String(error && error.stack || error).slice(0, 600);
};

let service;
module.exports = {
    createServer,
    onStart() {
        if (service) return;
        process.on('uncaughtException', keepError);
        service = createServer();
        service.on('error', () => module.exports.onExit());
        service.listen(11470, '127.0.0.1');
    },
    onExit() {
        if (!service) return;
        service.release();
        service.close();
        service = null;
    },
};
