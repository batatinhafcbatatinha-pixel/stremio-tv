const { readAviIndex, readAviKeyframe, readAviSound } = require('../src/frames/avi');
const { toRgba } = require('../src/frames/pictures');
const { decodeKeyframe, readHeader } = require('../src/frames/xvid');

const bits = (...parts) => {
    const all = parts.map(([value, count]) => value.toString(2).padStart(count, '0')).join('');
    return all.padEnd(Math.ceil(all.length / 8) * 8, '1').match(/.{8}/g).map((byte) => parseInt(byte, 2));
};
// 16x16, 25 steps a second, H.263 quantizer.
const header = [0, 0, 1, 0x20].concat(bits([0, 1], [1, 8], [0, 1], [1, 4], [0, 1], [0, 2], [1, 1], [25, 16], [1, 1], [0, 1], [1, 1],
    [16, 13], [1, 1], [16, 13], [1, 1], [0, 1], [1, 1], [0, 1], [0, 1], [0, 1], [1, 1], [1, 1], [0, 1], [0, 1]));
// One macroblock at quantizer 4 (DC in steps of 8): the first luma block
// `light` steps from middle grey (3 bits), the others as their neighbours.
const picture = (light) => [0, 0, 1, 0xB6].concat(bits([0, 2], [0, 1], [1, 1], [0, 5], [1, 1], [1, 1], [0, 3], [4, 5],
    [1, 1], [0, 1], [3, 4], [2, 3], [light > 0 ? light : light + 7, 3], [3, 3], [3, 3], [3, 3], [3, 2], [3, 2]));

const little = (value) => [value & 255, value >> 8 & 255, value >> 16 & 255, value >>> 24];
const text = (value) => Array.from(value, (char) => char.charCodeAt(0));
const chunk = (id, body) => text(id).concat(little(body.length), body, body.length % 2 ? [0] : []);
const film = ({ codec = 'XVID', absolute = false } = {}) => {
    const list = (id, body) => chunk('LIST', text(id).concat(body));
    const strh = (type, scale, rate) => chunk('strh', text(type).concat(new Array(16).fill(0), little(scale), little(rate), new Array(28).fill(0)));
    const sound = list('strl', strh('auds', 1, 100).concat(chunk('strf', [0x55, 0].concat(new Array(16).fill(0)))));
    const video = list('strl', strh('vids', 1, 25).concat(chunk('strf', new Array(16).fill(0).concat(text(codec), new Array(20).fill(0)))));
    const head = text('RIFF').concat(little(0), text('AVI '), list('hdrl', sound.concat(video)));
    const parts = [['01dc', 16, header.concat(picture(5))], ['00wb', 16, [1, 2, 3]], ['01dc', 0, [9, 9]], ['01dc', 16, picture(-5)]];
    const base = absolute ? head.length + 8 : 0;
    let at = 4;
    let body = [];
    let index = [];
    parts.forEach(([id, flags, data]) => {
        index = index.concat(text(id), little(flags), little(base + at), little(data.length));
        const bytes = chunk(id, data);
        body = body.concat(bytes);
        at += bytes.length;
    });
    return Uint8Array.from(head.concat(list('movi', body), chunk('idx1', index)));
};
const reader = (file) => jest.fn(async (start, length) => file.slice(start, start + length));

describe('keyframes of an AVI', () => {
    [false, true].forEach((absolute) => test(`indexed from the ${absolute ? 'file' : 'movi'}`, async () => {
        const read = reader(film({ absolute }));
        const index = await readAviIndex(read);
        expect(index.points.map((point) => point.time)).toEqual([0, 80]);
        const first = await readAviKeyframe(read, index, 79);
        const light = decodeKeyframe(first.data, readHeader(index.config.description));
        expect(first.time).toBe(0);
        expect(light).toMatchObject({ width: 16, height: 16 });
        expect(light.y[0]).toBe(133);
        expect(light.cb[0]).toBe(128);
    }));

    test('a picture without the size takes it from the first one', async () => {
        const read = reader(film());
        const index = await readAviIndex(read);
        const { time, data } = await readAviKeyframe(read, index, 5000);
        const dark = decodeKeyframe(data, readHeader(index.config.description));
        expect(time).toBe(80);
        expect(dark.y[0]).toBe(123);
        const rgba = toRgba(dark);
        expect(rgba).toHaveLength(16 * 16 * 4);
        expect(rgba[0]).toBe(rgba[2]);
    });

    test('other files are left to the other readers', async () => {
        expect(await readAviIndex(reader(film({ codec: 'WMV3' })))).toBeNull();
        expect(await readAviIndex(reader(new Uint8Array(100)))).toBeNull();
    });

    it('finds the MP3 sound between the pictures', async () => {
        const file = film();
        const [piece, ...others] = await readAviSound(reader(file));
        expect(others).toEqual([]);
        expect(piece.time).toBe(0);
        expect(Array.from(file.slice(piece.at, piece.at + piece.size))).toEqual([1, 2, 3]);
    });
});
