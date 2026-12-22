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
                seed.asked = (seed.asked || 0) + 1;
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

// One block at a time, each taking ms.
const oneByOne = (ms) => {
    let free = 0;
    return () => { free = Math.max(free, Date.now()) + ms; return free - Date.now(); };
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

test('a late peer gets a deeper queue', async () => {
    const late = seeder(() => 900);
    await join([late], async (client) => {
        client.select(0, COUNT - 1, false);
        await new Promise((resolve) => setTimeout(resolve, 7000));
        // 5 blocks each 900 ms (90 KB/s) before.
        expect(late.deepest).toBeGreaterThanOrEqual(12);
    });
}, 15000);

test('slow peers work on the pieces after the one read, faster peers or not', async () => {
    const slow = [seeder(oneByOne(500)), seeder(oneByOne(500))];
    await join([seeder(oneByOne(20)), ...slow], async (client) => {
        client.select(0, COUNT - 1, false);
        await new Promise((resolve) => setTimeout(resolve, 7000));
        // Left idle after the first requests before: at most 6.
        slow.forEach((seed) => expect(seed.asked).toBeGreaterThan(10));
    });
}, 15000);

test('a read from the middle of a piece goes on to the next pieces first', async () => {
    const asked = [];
    const seed = seeder((i, offset) => { asked.push(i * 64 + offset / BLOCK); return 20; });
    await join([seed], async (client) => {
        const start = PIECE + 40 * BLOCK;
        const end = 3 * PIECE - 1;
        expect((await read(client, start, end)).equals(content.subarray(start, end + 1))).toBe(true);
        // The 40 blocks before the start came before piece 2.
        const before = asked.findIndex((block) => block >= 64 && block < 104);
        const next = asked.findIndex((block) => block === 3 * 64 - 1);
        expect(next).toBeGreaterThan(0);
        expect(before === -1 || before > next).toBe(true);
    });
}, 15000);

// The faster peer took from a slow one a block before the read, which it did
// not ask for, and the slow one asked for it again: forever, in one tick.
test('a faster peer never takes blocks it has no use for', async () => {
    const quick = oneByOne(10);
    const fast = seeder((i) => (i === 1 ? 4000 : quick()));
    const slow = [seeder(oneByOne(350)), seeder(oneByOne(350))];
    await join([fast, ...slow], async (client) => {
        let hotswaps = 0;
        client.on('hotswap', () => {
            hotswaps++;
            if (hotswaps > 2000) throw new Error('hotswap loop');
        });
        // Every peer has delivered something, then a seek near a piece's end.
        client.select(3, COUNT - 1, false);
        await new Promise((resolve) => setTimeout(resolve, 4500));
        client.deselect(3, COUNT - 1, false);
        const start = PIECE + 60 * BLOCK;
        expect((await read(client, start, 2 * PIECE - 1)).equals(content.subarray(start, 2 * PIECE))).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 3000));
        expect(hotswaps).toBeLessThan(50);
    });
}, 20000);
