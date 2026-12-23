// What the decoders of old video (xvid.js, divx3.js, mpeg2.js) share.

// A lookup for codes written as [code, bits, code, bits, ...].
export const table = (codes, width) => {
    const out = new Int16Array(1 << width).fill(-1);
    for (let i = 0; i < codes.length; i += 2) {
        const [code, bits] = [codes[i], codes[i + 1]];
        if (bits === 0) continue;
        const from = code << (width - bits);
        out.fill((i / 2) << 5 | bits, from, from + (1 << (width - bits)));
    }
    return out;
};

export const ZIGZAG = [
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

export const HORIZONTAL = [
    0, 1, 2, 3, 8, 9, 16, 17, 10, 11, 4, 5, 6, 7, 15, 14, 13, 12, 19, 18, 24, 25, 32, 33, 26, 27, 20, 21, 22, 23, 28, 29,
    30, 31, 34, 35, 40, 41, 48, 49, 42, 43, 36, 37, 38, 39, 44, 45, 46, 47, 50, 51, 56, 57, 58, 59, 52, 53, 54, 55, 60, 61, 62, 63,
];
export const VERTICAL = [
    0, 8, 16, 24, 1, 9, 2, 10, 17, 25, 32, 40, 48, 56, 57, 49, 41, 33, 26, 18, 3, 11, 4, 12, 19, 27, 34, 42, 50, 58, 35, 43,
    51, 59, 20, 28, 5, 13, 6, 14, 21, 29, 36, 44, 52, 60, 37, 45, 53, 61, 22, 30, 7, 15, 23, 31, 38, 46, 54, 62, 39, 47, 55, 63,
];

export const reader = (data, start) => {
    let at = start * 8;
    const end = data.length * 8;
    // Up to 24 bits; zeros past the end.
    const peek = (count, ahead = 0) => {
        const from = at + ahead;
        const byte = from >> 3;
        const word = ((data[byte] || 0) << 24 | (data[byte + 1] || 0) << 16 | (data[byte + 2] || 0) << 8 | (data[byte + 3] || 0)) >>> 0;
        return (word << (from & 7) >>> 0) >>> (32 - count);
    };
    const bits = (count) => {
        if (count === 0) return 0;
        const value = peek(count);
        at += count;
        if (at > end) throw new Error('picture: cut short');
        return value;
    };
    const code = (from, width) => {
        const found = from[peek(width)];
        if (found < 0) throw new Error('picture: bad code');
        at += found & 31;
        if (at > end) throw new Error('picture: cut short');
        return found >> 5;
    };
    return { peek, bits, code, skip: (count) => { at += count; }, untilByte: () => 8 - (at & 7) };
};

// Where the data after a start code begins, from a position on; -1 without one.
export const startCode = (data, matches, from = 0) => {
    for (let i = from; i + 4 < data.length; i++) {
        if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1 && matches(data[i + 3])) return i + 4;
    }
    return -1;
};

const COS = new Float32Array(64);
for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) COS[x * 8 + u] = (u === 0 ? Math.SQRT1_2 : 1) / 2 * Math.cos((2 * x + 1) * u * Math.PI / 16);
const half = new Float32Array(64);
// Most of a block is zeros: rows without anything are not worked out.
export const putBlock = (block, plane, at, stride) => {
    let rows = 0;
    let wide = false;
    for (let i = 1; i < 64; i++) {
        if (block[i] === 0) continue;
        rows = i >> 3;
        wide = true;
    }
    if (!wide) {
        for (let y = 0; y < 8; y++) plane.fill(block[0] / 8, at + y * stride, at + y * stride + 8);
        return;
    }
    for (let row = 0; row <= rows; row++) {
        const o = row * 8;
        let columns = 7;
        while (columns >= 0 && block[o + columns] === 0) columns--;
        for (let x = 0; x < 8; x++) {
            let sum = 0;
            for (let u = 0; u <= columns; u++) sum += block[o + u] * COS[x * 8 + u];
            half[o + x] = sum;
        }
    }
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            let sum = 0;
            for (let v = 0; v <= rows; v++) sum += half[v * 8 + x] * COS[y * 8 + v];
            // The plane clamps (Uint8ClampedArray).
            plane[at + y * stride + x] = sum;
        }
    }
};

// The picture as RGBA (BT.601, as video of this kind is).
export const toRgba = ({ width, height, stride, y, cb, cr }) => {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
            const light = 1.164 * (y[row * stride + column] - 16);
            const at = (row >> 1) * (stride / 2) + (column >> 1);
            const blue = cb[at] - 128;
            const red = cr[at] - 128;
            const to = (row * width + column) * 4;
            out[to] = light + 1.596 * red;
            out[to + 1] = light - 0.392 * blue - 0.813 * red;
            out[to + 2] = light + 2.017 * blue;
            out[to + 3] = 255;
        }
    }
    return out;
};
