const { nameFace, recognisable } = require('../src/faces/match');
const { toHeic, toRgba } = require('../src/frames/heic');
const { unpackModel } = require('../src/faces/unpack');
const { readTvMedia, saveTvMedia, tvDoes } = require('../src/common/tvMedia');

describe('films read by the TV itself', () => {
    afterEach(() => window.localStorage.clear());

    it('is on until turned off, only with the server of the TV and a TV that can', () => {
        expect(readTvMedia('frames')).toBe(true);
        expect(tvDoes('frames', 'http://127.0.0.1:11470/')).toBe(false); // no decoder here
        global.Worker = global.VideoDecoder = global.OffscreenCanvas = function () {};
        expect(tvDoes('xray', 'http://127.0.0.1:11470/')).toBe(true);
        expect(tvDoes('xray', 'http://192.168.0.2:11470/')).toBe(false);
        saveTvMedia('xray', false);
        expect(tvDoes('xray', 'http://127.0.0.1:11470/')).toBe(false);
        expect(tvDoes('frames', 'http://127.0.0.1:11470/')).toBe(true);
        // An LG with 1 GB: X-Ray starts off, and can be turned on.
        window.localStorage.clear();
        Object.defineProperty(window.navigator, 'deviceMemory', { value: 1, configurable: true });
        expect(tvDoes('xray', 'http://127.0.0.1:11470/')).toBe(false);
        expect(tvDoes('frames', 'http://127.0.0.1:11470/')).toBe(true);
        saveTvMedia('xray', true);
        expect(tvDoes('xray', 'http://127.0.0.1:11470/')).toBe(true);
        delete window.navigator.deviceMemory;
        delete global.Worker;
        delete global.VideoDecoder;
        delete global.OffscreenCanvas;
    });

    it('names a face only when it is close to one actor and clear of the others', () => {
        const cast = [[1, 0], null, [0, 1]];
        expect(nameFace([0.95, 0.31], cast)).toMatchObject({ actor: 0 });
        expect(nameFace([0.7, 0.71], cast)).toBeNull();
        expect(nameFace([0.3, 0.1], cast)).toMatchObject({ actor: 0 });
        expect(nameFace([0.2, 0], cast)).toBeNull();
        expect(nameFace([1, 0], [null])).toBeNull();
        const face = (w, eyes) => ({ w, h: w, points: [[0, 0], [eyes, 0]] });
        expect([face(100, 40), face(30, 12), face(100, 20)].map(recognisable)).toEqual([true, false, false]);
    });

    it('points the picture file at its own data', () => {
        const frame = Uint8Array.from([9, 8, 7, 6]);
        const file = toHeic(Uint8Array.from([1]), 3840, 2160, frame);
        const text = Array.from(file, (byte) => String.fromCharCode(byte)).join('');
        const iloc = text.indexOf('iloc') + 4;
        const offset = new DataView(file.buffer).getUint32(iloc + 4 + 2 + 2 + 2 + 2 + 2);
        expect(Array.from(file.slice(offset, offset + 4))).toEqual([9, 8, 7, 6]);
        expect(offset + 4).toBe(file.length);
    });

    it('turns 10 bit planes into a grey picture', () => {
        const plane = (width, height, value) => {
            const data = new Uint8Array(width * height * 2);
            for (let i = 0; i < width * height; i++) {
                data[i * 2] = value & 255;
                data[i * 2 + 1] = value >> 8;
            }
            return { width, height, stride: width * 2, data };
        };
        const out = toRgba({ y: plane(4, 4, 504), cb: plane(2, 2, 512), cr: plane(2, 2, 512) }, 2, 2);
        expect(Array.from(out.slice(0, 4))).toEqual([128, 128, 128, 255]);
        // The same grey in HDR is near paper white.
        const hdr = toRgba({ y: plane(4, 4, 504), cb: plane(2, 2, 512), cr: plane(2, 2, 512) }, 2, 2, true);
        expect(hdr[0]).toBeGreaterThan(165);
        expect(hdr[0]).toBeLessThan(230);
    });

    it('puts a packed model back together', () => {
        const header = Uint8Array.from('{"size":14,"runs":[[3,2]]}  ', (char) => char.charCodeAt(0));
        const file = new Uint8Array(4 + header.length + 4 + 6);
        const view = new DataView(file.buffer);
        view.setUint32(0, header.length, true);
        file.set(header, 4);
        view.setUint16(4 + header.length, 0x3C00, true); // 1
        view.setUint16(6 + header.length, 0xC100, true); // -2.5
        file.set([1, 2, 3, 4, 5, 6], 8 + header.length);
        const out = unpackModel(file.buffer);
        expect(Array.from(out.slice(0, 3)).concat(Array.from(out.slice(11)))).toEqual([1, 2, 3, 4, 5, 6]);
        const values = new DataView(out.buffer);
        expect([values.getFloat32(3, true), values.getFloat32(7, true)]).toEqual([1, -2.5]);
    });
});
