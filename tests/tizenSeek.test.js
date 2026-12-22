/** @jest-environment node */
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { readIndex, offsetAt } = require('../tizen/seekIndex');
const { createServer } = require('../tizen/service');

const MKV = [523, 6808, 12890];
const MP4 = [48, 6178, 12104];
const load = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name));
const reader = (data) => (start, length) => Promise.resolve(data.slice(start, start + length));

// Six seconds with a keyframe every two; positions as ffprobe gives them.
test.each([['index.mkv', MKV], ['index.mp4', MP4]])('finds the keyframes of %s', async (name, positions) => {
    const data = load(name);
    const index = await readIndex(data.length, reader(data));
    expect(index.times).toEqual([0, 2000, 4000]);
    [500, 2500, 5900].forEach((time, i) => {
        // A Matroska cue is the cluster with the frame (5 s of video).
        expect(positions[i] - offsetAt(index, time)).toBeGreaterThanOrEqual(0);
        expect(positions[i] - offsetAt(index, time)).toBeLessThan(name === 'index.mkv' ? MKV[2] : 1);
    });
});

test('a file with no index it reads gives none', async () => {
    const data = Buffer.alloc(200);
    expect(await readIndex(data.length, reader(data))).toBe(null);
    const cut = load('index.mp4').slice(0, 300);
    expect(await readIndex(cut.length, reader(cut))).toBe(null);
});

test('GET /seek brings the target of the torrent in use, and lets go of it', async () => {
    const hash = 'a'.repeat(40);
    const data = load('index.mkv');
    const reads = [];
    const engine = Object.assign(new EventEmitter(), {
        infoHash: hash, torrent: { name: 'video', length: data.length, pieceLength: 1024 },
        files: [{ name: 'index.mkv', length: data.length, offset: 0, createReadStream: ({ start, end }) => {
            reads.push(start);
            return Readable.from([data.slice(start, end + 1)]);
        } }],
        select: jest.fn(), deselect: jest.fn(), destroy() {},
        swarm: { wires: [] },
    });
    const server = createServer(() => engine);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/${hash}/`;
    const seek = async (time) => (await fetch(`${url}0/seek?time=${time}`)).json();
    expect(await seek(4500)).toEqual({ ready: false });
    await fetch(`${url}create`, { method: 'POST', body: '{}' });
    expect(await seek(4500)).toEqual({ ready: true });
    const index = await readIndex(data.length, reader(data));
    expect(reads[reads.length - 1]).toBe(offsetAt(index, 4500));
    expect(engine.deselect).toHaveBeenCalledTimes(engine.select.mock.calls.filter((call) => call[2] === 2).length);
    await new Promise((resolve) => server.close(resolve));
});
