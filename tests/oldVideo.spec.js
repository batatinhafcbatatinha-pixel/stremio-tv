const zlib = require('zlib');
const { readAviIndex, readAviKeyframe } = require('../src/frames/avi');
const { decodeDivx3 } = require('../src/frames/divx3');
const { fromStream } = require('../src/frames/heic');
const { decodePicture } = require('../src/frames/mpeg2');
const { readMpegIndex, readMpegKeyframe } = require('../src/frames/mpegStream');
// 48x32 films made by FFmpeg, and the light its own decoder gives four points.
const films = require('./fixtures/oldVideo.json');

const open = (name) => {
    const file = new Uint8Array(zlib.gunzipSync(Buffer.from(films[name].file, 'base64')));
    return { size: file.length, read: async (start, length) => file.slice(start, start + length) };
};
const expectLight = ({ width, height, stride, y }, light) => {
    expect([width, height]).toEqual([48, 32]);
    [[0, 0], [12, 20], [31, 47]].forEach(([row, column], i) => expect(Math.abs(y[row * stride + column] - light[i])).toBeLessThanOrEqual(1));
};

test('DivX 3 in an AVI', async () => {
    const { read } = open('divx3.avi');
    const index = await readAviIndex(read);
    expect(index.config.codec).toBe('divx3');
    const { time, data } = await readAviKeyframe(read, index, 100);
    expect(time).toBe(80);
    expectLight(decodeDivx3(data, { width: index.config.codedWidth, height: index.config.codedHeight }), films['divx3.avi'].light);
});

['mpeg2.mpg', 'mpeg2.ts', 'mpeg1.mpg'].forEach((name) => test(`keyframe of ${name}`, async () => {
    const { read, size } = open(name);
    const index = await readMpegIndex(read, size);
    const { time, data } = await readMpegKeyframe(read, index, 0);
    expect(time).toBe(0);
    expectLight(decodePicture(Uint8Array.from([...index.description, ...data])), films[name].light);
}));

test('another kind of file is left to the other readers', async () => {
    expect(await readMpegIndex(async () => new Uint8Array(4096).fill(7), 4096)).toBe(null);
});

test('HEVC of a TS as an MP4 has it', () => {
    const nal = (kind, ...body) => [0, 0, 1, kind << 1, 1, ...body];
    const { description, data } = fromStream(Uint8Array.from([...nal(32, 5), ...nal(33, 1, 2, 0, 0, 3, 1, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9), ...nal(34, 7), ...nal(19, 8, 9)]));
    expect(Array.from(data)).toEqual([0, 0, 0, 4, 38, 1, 8, 9]);
    expect(description[0]).toBe(1);
    // The profile (10 bits here), with the 3 that was only there as a guard gone.
    expect(Array.from(description.slice(1, 5))).toEqual([2, 0, 0, 1]);
    expect(description[22]).toBe(3);
});
