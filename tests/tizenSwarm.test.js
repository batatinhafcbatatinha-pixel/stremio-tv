/** @jest-environment node */
// The TV torrent engine against local seeders that answer late or only some
// blocks, as real swarms do (round 5: 25 peers, 0.4 MB/s on a 90 Mbps link).
const crypto = require('crypto');
const torrentStream = require('torrent-stream');
const { openTorrent } = require('../tizen/engine');

const BLOCK = 16384;
const PIECE = 64 * BLOCK;
const COUNT = 12;
const data = crypto.createHash('sha256').update('seed').digest();
const content = Buffer.alloc(PIECE * COUNT);
for (let i = 0; i < content.length; i += 4) content.writeUInt32LE((i * 2654435761 + data[i % 32]) >>> 0, i);
const hashes = Array.from({ length: COUNT }, (_, i) => crypto.createHash('sha1').update(content.subarray(i * PIECE, (i + 1) * PIECE)).digest());
const metadata = Buffer.concat([
    Buffer.from('d4:infod6:lengthi' + content.length + 'e4:name10:sample.mp412:piece lengthi' + PIECE + 'e6:pieces' + COUNT * 20 + ':'),
    ...hashes, Buffer.from('ee'),
]);

// answer(piece, offset): ms to wait before sending the block, null for never.
const seeder = (answer) => {
    const seed = torrentStream(metadata, {
        dht: false, tracker: false, memoryOnly: true,
        storage: () => ({
            get(i, opts, done) {
                const offset = opts && opts.offset || 0;
                const send = () => done(null, content.subarray(i * PIECE + offset, i * PIECE + offset + (opts && opts.length || PIECE)));
                if (!opts || !opts.length) return process.nextTick(send);
                const wait = answer(i, offset);
                seed.waiting = (seed.waiting || 0) + 1;
                seed.deepest = Math.max(seed.deepest || 0, seed.waiting);
                if (wait !== null) setTimeout(() => { seed.waiting--; send(); }, wait);
            },
            put() {}, close() {},
        }),
    });
    seed.on('wire', (wire) => wire.on('interested', () => wire.unchoke()));
    return seed;
};

const join = async (seeds, use) => {
    let client;
    try {
        await Promise.all(seeds.map((seed) => new Promise((resolve) => seed.listen(resolve))));
        client = openTorrent(seeds[0].infoHash, [], false);
        seeds.forEach((seed, i) => setTimeout(() => client.connect('127.0.0.1:' + seed.port), i * 50));
        await new Promise((resolve) => client.ready(resolve));
        await use(client);
    } finally {
        if (client) client.destroy();
        seeds.forEach((seed) => seed.destroy());
    }
};

const read = (client, start, end) => new Promise((resolve, reject) => {
    const chunks = [];
    const stream = client.files[0].createReadStream({ start, end });
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
});

test('a read inside a piece ends with its blocks, not with the whole piece', async () => {
    const start = PIECE + 20 * BLOCK + 100;
    const end = PIECE + 30 * BLOCK + 7;
    // The rest of the piece never comes.
    const only = (i, offset) => (i === 1 && offset >= 20 * BLOCK && offset <= 30 * BLOCK ? 5 : null);
    await join([seeder(only)], async (client) => {
        expect((await read(client, start, end)).equals(content.subarray(start, end + 1))).toBe(true);
        expect(client.bitfield.get(1)).toBeFalsy();
    });
}, 8000);

test('bytes stay right across pieces read while they download', async () => {
    const jitter = (i, offset) => (offset / BLOCK * 7 + i) % 40;
    await join([seeder(jitter), seeder(jitter), seeder(jitter)], async (client) => {
        for (const [start, end] of [[PIECE - 5, 3 * PIECE + 9], [5 * PIECE + 12345, content.length - 1], [0, PIECE - 1], [100, 100]]) {
            expect((await read(client, start, end)).equals(content.subarray(start, end + 1))).toBe(true);
        }
    });
}, 20000);

test('late peers get a deep queue and work on the pieces after the one read', async () => {
    const fast = seeder(() => 100);
    const late = [seeder(() => 900), seeder(() => 900)];
    await join([fast, ...late], async (client) => {
        client.select(0, COUNT - 1, false);
        await new Promise((resolve) => setTimeout(resolve, 5000));
        // 5 blocks each 900 ms (90 KB/s) before, and none while a faster
        // peer had the piece.
        late.forEach((seed) => expect(seed.deepest).toBeGreaterThanOrEqual(16));
    });
}, 15000);

test('a read from the middle of a piece goes past its end without the blocks before', async () => {
    const start = PIECE + 40 * BLOCK;
    const end = 3 * PIECE - 1;
    // The blocks before the start never come. The read waited for them.
    const only = (i, offset) => (i === 1 && offset < 40 * BLOCK ? null : 5);
    await join([seeder(only)], async (client) => {
        expect((await read(client, start, end)).equals(content.subarray(start, end + 1))).toBe(true);
        expect(client.bitfield.get(1)).toBeFalsy();
    });
}, 8000);

test('a reader past an unfinished piece wakes up when the awaited block completes the next', async () => {
    const start = PIECE + 40 * BLOCK;
    const end = 3 * PIECE - 1;
    // Block 5 of piece 2 comes after all the others, and the piece is done.
    const answer = (i, offset) => (i === 1 && offset < 40 * BLOCK ? null : i === 2 && offset === 5 * BLOCK ? 1200 : 5);
    await join([seeder(answer)], async (client) => {
        expect((await read(client, start, end)).equals(content.subarray(start, end + 1))).toBe(true);
    });
}, 8000);

test('the pieces ahead are asked for before the blocks a seek skipped', async () => {
    const asked = [];
    await join([seeder((i, offset) => { asked.push(i * 64 + offset / BLOCK); return 20; })], async (client) => {
        await read(client, PIECE + 40 * BLOCK, 3 * PIECE - 1);
        const skipped = asked.findIndex((block) => block >= 64 && block < 104);
        const last = asked.indexOf(3 * 64 - 1);
        expect(last).toBeGreaterThan(0);
        expect(skipped === -1 || skipped > last).toBe(true);
    });
}, 8000);

test('stays interested in its peers when nothing is left to ask for', async () => {
    const seed = seeder(() => 5);
    const lost = jest.fn();
    seed.on('wire', (wire) => wire.on('uninterested', lost));
    await join([seed], async (client) => {
        await read(client, 0, PIECE - 1);
        await read(client, 2 * PIECE, 3 * PIECE - 1);
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(client.selection).toHaveLength(0);
        expect(client.swarm.wires[0].amInterested).toBe(true);
        expect(client.swarm.wires[0].peerChoking).toBe(false);
        expect(lost).not.toHaveBeenCalled();
    });
}, 8000);

test('an evicted piece keeps the blocks it is told to, and completes with the others', async () => {
    let quiet = false;
    const again = [];
    await join([seeder((i, offset) => { if (quiet) again.push(offset / BLOCK); return 5; })], async (client) => {
        await read(client, 0, PIECE - 1);
        quiet = true;
        client.forget(0, content.subarray(0, PIECE), 10 * BLOCK, 20 * BLOCK);
        const start = 12 * BLOCK + 3;
        expect((await read(client, start, 20 * BLOCK - 1)).equals(content.subarray(start, 20 * BLOCK))).toBe(true);
        // The seeder drops a block asked again right after its cancel.
        await new Promise((resolve) => setTimeout(resolve, 200));
        client.select(0, 0, false);
        await new Promise((resolve) => client.once('verify', resolve));
        expect(client.bitfield.get(0)).toBeTruthy();
        expect(again.filter((block) => block >= 10 && block < 20)).toEqual([]);
    });
}, 8000);

test('seeks do not drop the half-read ends of the film', async () => {
    await join([seeder(() => 5)], async (client) => {
        client.pinned = [0, COUNT - 1];
        // The start, then more half-read pieces than are kept.
        for (const i of [0, 2, 3, 4, 5, 6, 7]) await read(client, i * PIECE, i * PIECE + BLOCK - 1);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(client.bitfield.get(0) || client.partial(0, 0)).toBeTruthy();
    });
}, 8000);
