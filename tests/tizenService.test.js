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
    } finally {
        seed.destroy();
    }
}, 15000);
