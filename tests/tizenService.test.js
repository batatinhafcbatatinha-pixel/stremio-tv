/** @jest-environment node */
const { EventEmitter } = require('events');
const { Readable } = require('stream');
const { createServer } = require('../tizen/service');

const hash = 'abcde'.repeat(8);
const data = Buffer.from('0123456789');
let server;
let url;
let open;
let engine;

beforeEach(async () => {
    engine = Object.assign(new EventEmitter(), {
        infoHash: hash, torrent: { name: 'video', length: data.length },
        files: [{
            name: 'sample.mp4', path: 'sample.mp4', length: data.length, offset: 0,
            createReadStream: ({ start, end }) => Readable.from([data.slice(start, end + 1)]),
        }],
        swarm: { wires: [], downloaded: 5, uploaded: 0, downloadSpeed: () => 1, uploadSpeed: () => 0 },
        destroy: jest.fn(),
    });
    open = jest.fn(() => engine);
    server = createServer(open);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = 'http://127.0.0.1:' + server.address().port + '/';
});
afterEach(() => new Promise((resolve) => server.close(resolve)));

test('accepts core settings, announces trackers, streams ranges and releases the swarm', async () => {
    const settings = await (await fetch(url + 'settings')).json();
    expect(settings.values.serverVersion).toMatch(/^tv-tizen-/);
    const announce = await fetch(url + hash + '/create', {
        method: 'POST', body: JSON.stringify({ peerSearch: { sources: ['tracker:udp://example.org:1234', 'dht:abc'] } }),
    });
    expect(await announce.json()).toEqual({ infoHash: hash });
    // Peers and metadata are looked for before the player asks for bytes.
    expect(open).toHaveBeenCalledWith(hash, ['udp://example.org:1234']);
    const file = url + hash + '/0';
    const head = await fetch(file, { method: 'HEAD' });
    expect(head.headers.get('content-length')).toBe('10');
    expect(open).toHaveBeenCalledWith(hash, ['udp://example.org:1234']);
    for (const [range, expected] of [['2-5', '2345'], ['-2', '89'], ['0-0', '0'], ['8-', '89']]) {
        const res = await fetch(file, { headers: { Range: 'bytes=' + range } });
        expect(res.status).toBe(206);
        expect(await res.text()).toBe(expected);
    }
    const invalid = await fetch(file, { headers: { Range: 'bytes=10-' } });
    expect(invalid.status).toBe(416);
    expect(invalid.headers.get('content-range')).toBe('bytes */10');
    expect(await (await fetch(file + '/stats.json')).json()).toMatchObject({ streamLen: 10, streamProgress: 0.5 });
    expect(open).toHaveBeenCalledTimes(1);
    await fetch(url + 'release', { method: 'POST' });
    expect(engine.destroy).toHaveBeenCalledTimes(1);
});

test('invalid hashes and probes do not open torrents', async () => {
    expect((await fetch(url + 'bad/0')).status).toBe(404);
    expect((await fetch(url + hash + '/0', { method: 'OPTIONS' })).status).toBe(204);
    expect(await (await fetch(url + hash + '/stats.json')).json()).toBeNull();
    expect(open).not.toHaveBeenCalled();
});

// Run a real BitTorrent exchange with discovery disabled on both sides.
test('streams verified bytes from a local peer without a PC server or disk cache', async () => {
    const torrentStream = require('torrent-stream');
    const { openTorrent } = require('../tizen/engine');
    const digest = require('crypto').createHash('sha1').update(data).digest();
    const metadata = Buffer.concat([
        Buffer.from('d4:infod6:lengthi10e4:name10:sample.mp412:piece lengthi16384e6:pieces20:'),
        digest, Buffer.from('ee'),
    ]);
    const seed = torrentStream(metadata, {
        dht: false, tracker: false, memoryOnly: true,
        storage: () => ({
            get(index, opts, done) { process.nextTick(done, null, data); },
            put() {},
            close() {},
        }),
    });
    seed.on('wire', (wire) => wire.on('interested', () => wire.unchoke()));
    try {
        await new Promise((resolve) => seed.listen(resolve));
        open.mockImplementation((id) => {
            const client = openTorrent(id, [], false);
            client.connect('127.0.0.1:' + seed.port);
            return client;
        });
        const res = await fetch(url + seed.infoHash + '/0', {
            headers: { Range: 'bytes=3-6' }, signal: AbortSignal.timeout(10000),
        });
        expect(await res.text()).toBe('3456');
        // Reopened without any peer: the metadata is remembered.
        const again = openTorrent(seed.infoHash, [], false);
        try {
            await new Promise((resolve, reject) => {
                again.once('ready', resolve);
                setTimeout(() => reject(new Error('metadata not remembered')), 3000);
            });
            expect(again.files[0].name).toBe('sample.mp4');
        } finally {
            again.destroy();
        }
    } finally {
        seed.destroy();
    }
}, 15000);

test('lookahead respects file offsets, HTTP ranges and cancellation', async () => {
    const { PassThrough } = require('stream');
    const { streamFile } = require('../tizen/engine');
    const size = 1024 * 1024;
    const reader = new PassThrough();
    const output = new PassThrough();
    const source = { offset: size / 2, createReadStream: jest.fn(() => reader) };
    const torrent = { torrent: { pieceLength: size }, select: jest.fn(), deselect: jest.fn() };
    streamFile(source, 0, 10 * size - 1, output, torrent);
    expect(torrent.select).toHaveBeenCalledWith(9, 10, false, expect.any(Function));
    output.emit('close');
    expect(torrent.deselect).toHaveBeenCalledWith(...torrent.select.mock.calls[0]);
    expect(reader.destroyed).toBe(true);
});

test('asks for the Matroska cues piece once, with the first request', () => {
    const { PassThrough } = require('stream');
    const { streamFile } = require('../tizen/engine');
    const size = 1024 * 1024;
    const engine = { torrent: { pieceLength: size }, select: jest.fn(), deselect: jest.fn() };
    const play = (file) => {
        const output = new PassThrough();
        streamFile({ ...file, createReadStream: () => new PassThrough() }, 0, 0, output, engine);
        output.emit('close');
    };
    const mkv = { name: 'Film.MKV', offset: size / 2, length: 20 * size };
    play(mkv);
    play(mkv);
    expect(engine.select.mock.calls).toEqual([[20, 20, false]]);
    expect(engine.pinned).toEqual([0, 20]);
    play({ name: 'film.mp4', offset: 0, length: 5 * size });
    expect(engine.select).toHaveBeenCalledTimes(1);
    expect(engine.pinned).toEqual([0, 4]);
});

test('cache keeps wanted pieces and the played file\'s ends while they fit', () => {
    const { keeps } = require('../tizen/engine');
    const MiB = 1024 * 1024;
    const engine = { selection: [{ from: 10, to: 12 }], pinned: [3, 900], torrent: { pieceLength: 4 * MiB }, cacheMiB: 48 };
    expect(keeps(engine, 11)).toBe(true);
    expect(keeps(engine, 3)).toBe(true);
    expect(keeps(engine, 900)).toBe(true);
    expect(keeps(engine, 4)).toBe(false);
    // 2 x 16 MiB pieces would take most of a 48 MiB budget: the ends go too.
    engine.torrent.pieceLength = 16 * MiB;
    expect(keeps(engine, 3)).toBe(false);
    expect(keeps(engine, 11)).toBe(true);
    expect(keeps({ ...engine, pinned: undefined }, 3)).toBe(false);
});

test('streams beyond the memory cache and seeks back through a real peer', async () => {
    const torrentStream = require('torrent-stream');
    const { openTorrent } = require('../tizen/engine');
    const size = 256 * 1024;
    const count = 160;
    const bytes = (i) => Buffer.alloc(size, i);
    const hashes = Array.from({ length: count }, (_, i) => require('crypto').createHash('sha1').update(bytes(i)).digest());
    const metadata = Buffer.concat([
        Buffer.from('d4:infod6:lengthi' + count * size + 'e4:name10:sample.mp412:piece lengthi' + size + 'e6:pieces' + count * 20 + ':'),
        ...hashes, Buffer.from('ee'),
    ]);
    const seed = torrentStream(metadata, {
        dht: false, tracker: false, memoryOnly: true,
        storage: () => ({
            get(i, opts, done) {
                const offset = opts && opts.offset || 0;
                process.nextTick(done, null, bytes(i).slice(offset, offset + (opts && opts.length || size)));
            },
            put() {}, close() {},
        }),
    });
    seed.on('wire', (wire) => wire.on('interested', () => wire.unchoke()));
    try {
        await new Promise((resolve) => seed.listen(resolve));
        open.mockImplementation((id) => {
            const client = openTorrent(id, [], false);
            client.connect('127.0.0.1:' + seed.port);
            return client;
        });
        await fetch(url + 'tv-cache/32', { method: 'POST' });
        const file = url + seed.infoHash + '/0';
        const response = await fetch(file, { signal: AbortSignal.timeout(60000) });
        const result = Buffer.from(await response.arrayBuffer());
        expect(result.length).toBe(size * count);
        for (let i = 0; i < count; i++) {
            expect(result.subarray(i * size, (i + 1) * size).equals(bytes(i))).toBe(true);
        }
        const back = await fetch(file, { headers: { Range: 'bytes=262142-262145' }, signal: AbortSignal.timeout(10000) });
        expect([...new Uint8Array(await back.arrayBuffer())]).toEqual([0, 0, 1, 1]);
    } finally {
        seed.destroy();
    }
}, 80000);

test('only accepts bounded cache sizes and applies changes to the active torrent', async () => {
    const change = (value) => fetch(url + 'tv-cache/' + value, { method: 'POST' });
    await change(16);
    await fetch(url + hash + '/0', { method: 'HEAD' });
    expect(engine.cacheMiB).toBe(16);
    expect((await change(1024)).status).toBe(404);
    expect(engine.cacheMiB).toBe(16);
    await change(64);
    expect(engine.cacheMiB).toBe(64);
    expect((await (await fetch(url + 'settings')).json()).values.tvCacheMiB).toBe(64);
    expect(engine.destroy).not.toHaveBeenCalled();
});
