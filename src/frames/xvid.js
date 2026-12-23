// Keyframes of MPEG-4 Part 2 video (XviD and DivX 4 and later), which the
// TV gives its player but not to WebCodecs. Only pictures that stand by
// themselves (I-VOPs), as asked by the seek strip and the X-Ray.
// Code tables: ISO/IEC 14496-2, as written in FFmpeg's mpeg4data.h (LGPL-2.1).

const INTRA_VLC = [
    2, 2, 6, 3, 15, 4, 13, 5, 12, 5, 21, 6, 19, 6, 18, 6, 23, 7, 31, 8, 30, 8, 29, 8, 37, 9,
    36, 9, 35, 9, 33, 9, 33, 10, 32, 10, 15, 10, 14, 10, 7, 11, 6, 11, 32, 11, 33, 11, 80, 12,
    81, 12, 82, 12, 14, 4, 20, 6, 22, 7, 28, 8, 32, 9, 31, 9, 13, 10, 34, 11, 83, 12, 85, 12,
    11, 5, 21, 7, 30, 9, 12, 10, 86, 12, 17, 6, 27, 8, 29, 9, 11, 10, 16, 6, 34, 9, 10, 10,
    13, 6, 28, 9, 8, 10, 18, 7, 27, 9, 84, 12, 20, 7, 26, 9, 87, 12, 25, 8, 9, 10, 24, 8,
    35, 11, 23, 8, 25, 9, 24, 9, 7, 10, 88, 12, 7, 4, 12, 6, 22, 8, 23, 9, 6, 10, 5, 11,
    4, 11, 89, 12, 15, 6, 22, 9, 5, 10, 14, 6, 4, 10, 17, 7, 36, 11, 16, 7, 37, 11, 19, 7,
    90, 12, 21, 8, 91, 12, 20, 8, 19, 8, 26, 8, 21, 9, 20, 9, 19, 9, 18, 9, 17, 9, 38, 11,
    39, 11, 92, 12, 93, 12, 94, 12, 95, 12, 3, 7,
];
// How many levels each run has, in the order of the codes: not last, last.
const LEVELS = [[27, 10, 5, 4, 3, 3, 3, 3, 2, 2, 1, 1, 1, 1, 1], [8, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]];
const EVENTS = [];
LEVELS.forEach((runs, last) => runs.forEach((count, run) => {
    for (let level = 1; level <= count; level++) EVENTS.push({ last, run, level });
}));
const ESCAPE = EVENTS.length;

const table = (codes, width) => {
    const out = new Int16Array(1 << width).fill(-1);
    for (let i = 0; i < codes.length; i += 2) {
        const [code, bits] = [codes[i], codes[i + 1]];
        if (bits === 0) continue;
        const from = code << (width - bits);
        out.fill((i / 2) << 4 | bits, from, from + (1 << (width - bits)));
    }
    return out;
};
const COEFFICIENTS = table(INTRA_VLC, 12);
const MCBPC = table([1, 1, 1, 3, 2, 3, 3, 3, 1, 4, 1, 6, 2, 6, 3, 6, 1, 9], 9);
const CBPY = table([3, 4, 5, 5, 4, 5, 9, 4, 3, 5, 7, 4, 2, 6, 11, 4, 2, 5, 3, 6, 5, 4, 10, 4, 4, 4, 8, 4, 6, 4, 3, 2], 6);
const DC_LUMA = table([3, 3, 3, 2, 2, 2, 2, 3, 1, 3, 1, 4, 1, 5, 1, 6, 1, 7, 1, 8, 1, 9, 1, 10, 1, 11], 11);
const DC_CHROMA = table([3, 2, 2, 2, 1, 2, 1, 3, 1, 4, 1, 5, 1, 6, 1, 7, 1, 8, 1, 9, 1, 10, 1, 11, 1, 12], 12);
const DC_THRESHOLD = [99, 13, 15, 17, 19, 21, 23, 0];
const DQUANT = [-1, -2, 1, 2];

const ZIGZAG = [
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];
const HORIZONTAL = [
    0, 1, 2, 3, 8, 9, 16, 17, 10, 11, 4, 5, 6, 7, 15, 14, 13, 12, 19, 18, 24, 25, 32, 33, 26, 27, 20, 21, 22, 23, 28, 29,
    30, 31, 34, 35, 40, 41, 48, 49, 42, 43, 36, 37, 38, 39, 44, 45, 46, 47, 50, 51, 56, 57, 58, 59, 52, 53, 54, 55, 60, 61, 62, 63,
];
const VERTICAL = [
    0, 8, 16, 24, 1, 9, 2, 10, 17, 25, 32, 40, 48, 56, 57, 49, 41, 33, 26, 18, 3, 11, 4, 12, 19, 27, 34, 42, 50, 58, 35, 43,
    51, 59, 20, 28, 5, 13, 6, 14, 21, 29, 36, 44, 52, 60, 37, 45, 53, 61, 22, 30, 7, 15, 23, 31, 38, 46, 54, 62, 39, 47, 55, 63,
];
const DEFAULT_MATRIX = [
    8, 17, 18, 19, 21, 23, 25, 27, 17, 18, 19, 21, 23, 25, 27, 28, 20, 21, 22, 23, 24, 26, 28, 30, 21, 22, 23, 24, 26, 28, 30, 32,
    22, 23, 24, 26, 28, 30, 32, 35, 23, 24, 26, 28, 30, 32, 35, 38, 25, 26, 28, 30, 32, 35, 38, 41, 27, 28, 30, 32, 35, 38, 41, 45,
];
const lumaScale = (q) => (q < 5 ? 8 : q < 9 ? 2 * q : q < 25 ? q + 8 : 2 * q - 16);
const chromaScale = (q) => (q < 5 ? 8 : q < 25 ? (q + 13) >> 1 : q - 6);

const reader = (data, start) => {
    let at = start * 8;
    const end = data.length * 8;
    // Up to 24 bits; zeros past the end.
    const peek = (count) => {
        const byte = at >> 3;
        const word = ((data[byte] || 0) << 24 | (data[byte + 1] || 0) << 16 | (data[byte + 2] || 0) << 8 | (data[byte + 3] || 0)) >>> 0;
        return (word << (at & 7) >>> 0) >>> (32 - count);
    };
    const bits = (count) => {
        if (count === 0) return 0;
        const value = peek(count);
        at += count;
        if (at > end) throw new Error('mpeg4: cut short');
        return value;
    };
    const code = (from, width) => {
        const found = from[peek(width)];
        if (found < 0) throw new Error('mpeg4: bad code');
        at += found & 15;
        if (at > end) throw new Error('mpeg4: cut short');
        return found >> 4;
    };
    return { peek, bits, code, skip: (count) => { at += count; } };
};

const startCode = (data, matches) => {
    for (let i = 0; i + 4 < data.length; i++) {
        if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1 && matches(data[i + 3])) return i + 4;
    }
    return -1;
};

const readMatrix = (read) => {
    const matrix = new Array(64);
    let last = 0;
    let i = 0;
    for (; i < 64; i++) {
        const value = read.bits(8);
        if (value === 0) break;
        last = value;
        matrix[ZIGZAG[i]] = value;
    }
    for (; i < 64; i++) matrix[ZIGZAG[i]] = last;
    return matrix;
};

// The stream's own header (VOL), at the start of the file or of a keyframe.
export const readHeader = (data) => {
    const start = startCode(data, (code) => code >= 0x20 && code <= 0x2f);
    if (start < 0) return null;
    const read = reader(data, start);
    read.skip(9);
    let version = 1;
    if (read.bits(1)) {
        version = read.bits(4);
        read.skip(3);
    }
    if (read.bits(4) === 15) read.skip(16);
    if (read.bits(1)) {
        read.skip(3);
        if (read.bits(1)) read.skip(79);
    }
    if (read.bits(2) !== 0) throw new Error('mpeg4: shape');
    read.skip(1);
    const resolution = read.bits(16);
    read.skip(1);
    const timeBits = Math.max(1, 32 - Math.clz32(Math.max(0, resolution - 1)));
    if (read.bits(1)) read.skip(timeBits);
    read.skip(1);
    const width = read.bits(13);
    read.skip(1);
    const height = read.bits(13);
    read.skip(1);
    const interlaced = read.bits(1) === 1;
    read.skip(1);
    const sprite = read.bits(version === 1 ? 1 : 2);
    if (sprite === 1) throw new Error('mpeg4: sprite');
    if (sprite === 2) read.skip(9);
    if (read.bits(1)) throw new Error('mpeg4: depth');
    let matrix = null;
    if (read.bits(1)) {
        matrix = read.bits(1) ? readMatrix(read) : DEFAULT_MATRIX;
        if (read.bits(1)) readMatrix(read);
    }
    if (version !== 1) read.skip(1);
    if (read.bits(1) === 0) throw new Error('mpeg4: complexity');
    read.skip(1);
    if (read.bits(1)) throw new Error('mpeg4: partitions');
    if (width === 0 || height === 0) throw new Error('mpeg4: size');
    return { width, height, timeBits, interlaced, matrix };
};

const COS = new Float32Array(64);
for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) COS[x * 8 + u] = (u === 0 ? Math.SQRT1_2 : 1) / 2 * Math.cos((2 * x + 1) * u * Math.PI / 16);
const half = new Float32Array(64);
// Most of a block is zeros: rows without anything are not worked out.
const putBlock = (block, plane, at, stride) => {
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

// data: one keyframe as the file has it. header: used when it brings none.
// Returns the planes { width, height, stride, y, cb, cr } (4:2:0).
export const decodeKeyframe = (data, header) => {
    const start = startCode(data, (code) => code === 0xb6);
    if (start < 0) throw new Error('mpeg4: no picture');
    const { width, height, timeBits, interlaced, matrix } = readHeader(data.subarray(0, start)) || header;
    const read = reader(data, start);
    if (read.bits(2) !== 0) throw new Error('mpeg4: not a keyframe');
    while (read.bits(1));
    read.skip(1 + timeBits + 1);
    if (read.bits(1) === 0) throw new Error('mpeg4: empty picture');
    const threshold = DC_THRESHOLD[read.bits(3)];
    let vertical = false;
    if (interlaced) {
        read.skip(1);
        vertical = read.bits(1) === 1;
    }
    let quant = read.bits(5);
    if (quant === 0) throw new Error('mpeg4: quantizer');

    const columns = (width + 15) >> 4;
    const rows = (height + 15) >> 4;
    const stride = columns * 16;
    const planes = [
        { size: 2 * columns, at: 0, plane: new Uint8ClampedArray(stride * rows * 16), stride },
        { size: columns, at: 1, plane: new Uint8ClampedArray(stride * rows * 4), stride: stride / 2 },
        { size: columns, at: 2, plane: new Uint8ClampedArray(stride * rows * 4), stride: stride / 2 },
    ].map((plane, index) => {
        // Of each block already read: its DC, first column and first row. One
        // more row and column at the start stand for what is outside.
        const across = plane.size + 1;
        const blocks = across * ((index === 0 ? 2 : 1) * rows + 1);
        return { ...plane, across, dc: new Int16Array(blocks).fill(1024), ac: new Int16Array(blocks * 16), quants: new Uint8Array(blocks) };
    });
    const block = new Int32Array(64);

    // The run and level of the next coefficient; escapes add to the longest
    // level or run the table has, or spell them out.
    const nextEvent = () => {
        let index = read.code(COEFFICIENTS, 12);
        if (index !== ESCAPE) {
            const { last, run, level } = EVENTS[index];
            return { last, run, level: read.bits(1) ? -level : level };
        }
        const longerRun = read.bits(1) === 1;
        if (longerRun && read.bits(1) === 1) {
            const last = read.bits(1);
            const run = read.bits(6);
            read.skip(1);
            const level = read.bits(12) << 20 >> 20;
            read.skip(1);
            return { last, run, level };
        }
        index = read.code(COEFFICIENTS, 12);
        if (index === ESCAPE) throw new Error('mpeg4: bad code');
        const event = EVENTS[index];
        const counts = LEVELS[event.last];
        const run = event.run + (longerRun ? counts.filter((count) => count >= event.level).length : 0);
        const level = event.level + (longerRun ? 0 : counts[event.run]);
        return { last: event.last, run, level: read.bits(1) ? -level : level };
    };

    const readBlock = (area, column, row, coded, predicted, at, lines) => {
        const { across, dc, ac, quants } = area;
        const here = (row + 1) * across + column + 1;
        const left = here - 1;
        const above = here - across;
        const corner = above - 1;
        const fromAbove = Math.abs(dc[left] - dc[corner]) < Math.abs(dc[corner] - dc[above]);
        const scale = area.at === 0 ? lumaScale(quant) : chromaScale(quant);
        block.fill(0);
        const separateDc = quant < threshold;
        if (separateDc) {
            const size = area.at === 0 ? read.code(DC_LUMA, 11) : read.code(DC_CHROMA, 12);
            if (size > 0) {
                const value = read.bits(size);
                block[0] = value >> (size - 1) ? value : value - (1 << size) + 1;
                if (size > 8) read.skip(1);
            }
        }
        if (coded) {
            const scan = vertical ? VERTICAL : !predicted ? ZIGZAG : fromAbove ? HORIZONTAL : VERTICAL;
            let i = separateDc ? 1 : 0;
            for (;;) {
                const { last, run, level } = nextEvent();
                i += run;
                if (i > 63) throw new Error('mpeg4: too many');
                block[scan[i++]] = level;
                if (last) break;
            }
        }
        block[0] += Math.floor(((fromAbove ? dc[above] : dc[left]) + (scale >> 1)) / scale);
        if (predicted) {
            const from = fromAbove ? above : left;
            const other = quants[from];
            for (let i = 1; i < 8; i++) {
                const value = ac[from * 16 + (fromAbove ? 8 : 0) + i];
                block[fromAbove ? i : i * 8] += other === quant || other === 0 ? value : Math.round(value * other / quant);
            }
        }
        quants[here] = quant;
        for (let i = 1; i < 8; i++) {
            ac[here * 16 + i] = block[i * 8];
            ac[here * 16 + 8 + i] = block[i];
        }
        block[0] = Math.max(0, Math.min(2047, block[0] * scale));
        dc[here] = block[0];
        const odd = (quant - 1) | 1;
        for (let i = 1; i < 64; i++) {
            const level = block[i];
            if (level === 0) continue;
            const size = matrix ? (Math.abs(level) * quant * matrix[i]) >> 3 : 2 * quant * Math.abs(level) + odd;
            block[i] = level < 0 ? -size : size;
        }
        putBlock(block, area.plane, at, lines);
    };

    const [luma, cb, cr] = planes;
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            let type = read.code(MCBPC, 9);
            while (type === 8) type = read.code(MCBPC, 9);
            const predicted = read.bits(1) === 1;
            const coded = read.code(CBPY, 6) << 2 | type & 3;
            if (type >= 4) quant = Math.max(1, Math.min(31, quant + DQUANT[read.bits(2)]));
            const fields = interlaced && read.bits(1) === 1;
            const at = row * 16 * stride + column * 16;
            for (let i = 0; i < 4; i++) {
                const down = i >> 1;
                readBlock(luma, column * 2 + (i & 1), row * 2 + down, coded >> (5 - i) & 1, predicted,
                    at + (i & 1) * 8 + down * (fields ? 1 : 8) * stride, fields ? 2 * stride : stride);
            }
            const small = row * 8 * stride / 2 + column * 8;
            readBlock(cb, column, row, coded >> 1 & 1, predicted, small, stride / 2);
            readBlock(cr, column, row, coded & 1, predicted, small, stride / 2);
        }
    }
    return { width, height, stride, y: luma.plane, cb: cb.plane, cr: cr.plane };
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
