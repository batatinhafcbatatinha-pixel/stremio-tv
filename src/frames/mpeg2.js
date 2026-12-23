// Pictures of MPEG-1 and MPEG-2 video that stand by themselves (DVDs, TV
// recordings), which the TV gives its player but not to WebCodecs.
// Code tables: ISO/IEC 11172-2 and 13818-2, as written in FFmpeg's
// mpeg12data.c (LGPL-2.1).
import { VERTICAL, ZIGZAG, putBlock, reader, startCode, table } from './pictures';

const DC_LUMA_CODES = [
    4, 3, 0, 2, 1, 2, 5, 3, 6, 3, 14, 4, 30, 5, 62, 6, 126, 7, 254, 8, 510, 9, 511, 9,
];
const DC_CHROMA_CODES = [
    0, 2, 1, 2, 2, 2, 6, 3, 14, 4, 30, 5, 62, 6, 126, 7, 254, 8, 510, 9, 1022, 10, 1023, 10,
];
// Tables B.14 (MPEG-1 and most of MPEG-2) and B.15; the last two are the escape and the end of a block.
const AC_ONE = [
    3, 2, 4, 4, 5, 5, 6, 7, 38, 8, 33, 8, 10, 10, 29, 12, 24, 12, 19, 12, 16, 12, 26, 13, 25, 13, 24, 13, 23, 13, 31, 14, 30,
    14, 29, 14, 28, 14, 27, 14, 26, 14, 25, 14, 24, 14, 23, 14, 22, 14, 21, 14, 20, 14, 19, 14, 18, 14, 17, 14, 16, 14, 24,
    15, 23, 15, 22, 15, 21, 15, 20, 15, 19, 15, 18, 15, 17, 15, 16, 15, 3, 3, 6, 6, 37, 8, 12, 10, 27, 12, 22, 13, 21, 13, 31,
    15, 30, 15, 29, 15, 28, 15, 27, 15, 26, 15, 25, 15, 19, 16, 18, 16, 17, 16, 16, 16, 5, 4, 4, 7, 11, 10, 20, 12, 20, 13, 7,
    5, 36, 8, 28, 12, 19, 13, 6, 5, 15, 10, 18, 12, 7, 6, 9, 10, 18, 13, 5, 6, 30, 12, 20, 16, 4, 6, 21, 12, 7, 7, 17, 12, 5,
    7, 17, 13, 39, 8, 16, 13, 35, 8, 26, 16, 34, 8, 25, 16, 32, 8, 24, 16, 14, 10, 23, 16, 13, 10, 22, 16, 8, 10, 21, 16, 31,
    12, 26, 12, 25, 12, 23, 12, 22, 12, 31, 13, 30, 13, 29, 13, 28, 13, 27, 13, 31, 16, 30, 16, 29, 16, 28, 16, 27, 16, 1, 6,
    2, 2,
];
const AC_TWO = [
    2, 2, 6, 3, 7, 4, 28, 5, 29, 5, 5, 6, 4, 6, 123, 7, 124, 7, 35, 8, 34, 8, 250, 8, 251, 8, 254, 8, 255, 8, 31, 14, 30, 14,
    29, 14, 28, 14, 27, 14, 26, 14, 25, 14, 24, 14, 23, 14, 22, 14, 21, 14, 20, 14, 19, 14, 18, 14, 17, 14, 16, 14, 24, 15,
    23, 15, 22, 15, 21, 15, 20, 15, 19, 15, 18, 15, 17, 15, 16, 15, 2, 3, 6, 5, 121, 7, 39, 8, 32, 8, 22, 13, 21, 13, 31, 15,
    30, 15, 29, 15, 28, 15, 27, 15, 26, 15, 25, 15, 19, 16, 18, 16, 17, 16, 16, 16, 5, 5, 7, 7, 252, 8, 12, 10, 20, 13, 7, 5,
    38, 8, 28, 12, 19, 13, 6, 6, 253, 8, 18, 12, 7, 6, 4, 9, 18, 13, 6, 7, 30, 12, 20, 16, 4, 7, 21, 12, 5, 7, 17, 12, 120, 7,
    17, 13, 122, 7, 16, 13, 33, 8, 26, 16, 37, 8, 25, 16, 36, 8, 24, 16, 5, 9, 23, 16, 7, 9, 22, 16, 13, 10, 21, 16, 31, 12,
    26, 12, 25, 12, 23, 12, 22, 12, 31, 13, 30, 13, 29, 13, 28, 13, 27, 13, 31, 16, 30, 16, 29, 16, 28, 16, 27, 16, 1, 6, 6,
    4,
];
const INCREMENTS = [
    1, 1, 3, 3, 2, 3, 3, 4, 2, 4, 3, 5, 2, 5, 7, 7, 6, 7, 11, 8, 10, 8, 9, 8, 8, 8, 7, 8, 6, 8, 23, 10, 22, 10, 21, 10, 20,
    10, 19, 10, 18, 10, 35, 11, 34, 11, 33, 11, 32, 11, 31, 11, 30, 11, 29, 11, 28, 11, 27, 11, 26, 11, 25, 11, 24, 11, 8, 11,
    15, 11, 0, 8,
];
const AC = [table(AC_ONE, 16), table(AC_TWO, 16)];
const DC_LUMA = table(DC_LUMA_CODES, 9);
const DC_CHROMA = table(DC_CHROMA_CODES, 10);
const INCREMENT = table(INCREMENTS, 11);
const ESCAPE = 111;
const END = 112;
// How many levels each run has, in the order of the codes.
const EVENTS = [];
[40, 18, 5, 4, 3, 3, 3].concat(new Array(10).fill(2), new Array(15).fill(1)).forEach((count, run) => {
    for (let level = 1; level <= count; level++) EVENTS.push({ run, level });
});
const DEFAULT_MATRIX = [
    8, 16, 19, 22, 26, 27, 29, 34, 16, 16, 22, 24, 27, 29, 34, 37, 19, 22, 26, 27, 29, 34, 34, 38, 22, 22, 26, 27, 29, 34, 37, 40,
    22, 26, 27, 29, 32, 35, 40, 48, 26, 27, 29, 32, 35, 40, 48, 58, 26, 27, 29, 34, 38, 46, 56, 69, 27, 29, 35, 38, 46, 56, 69, 83,
];
const QUANTIZERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48, 52, 56, 64, 72, 80, 88, 96, 104, 112];

const readMatrix = (read) => {
    const matrix = new Array(64);
    for (let i = 0; i < 64; i++) matrix[ZIGZAG[i]] = read.bits(8);
    return matrix;
};

// data: the bytes of the picture, after the sequence header they need.
// Returns the planes as xvid.js does.
export const decodePicture = (data) => {
    let film = null;
    let picture = null;
    let planes = null;
    const block = new Int32Array(64);

    const slice = (read, line) => {
        const { matrix, columns } = film;
        const { stride, y, cb, cr } = planes;
        const scaleOf = (value) => (picture.steps ? QUANTIZERS[value] : film.two ? 2 * value : value);
        let quant = scaleOf(read.bits(5));
        while (read.bits(1)) read.skip(8);
        const middle = 128 << picture.precision;
        const dc = [middle, middle, middle];
        const scan = picture.vertical ? VERTICAL : ZIGZAG;
        const codes = AC[picture.format];
        const readBlock = (part, plane, at, lines) => {
            block.fill(0);
            const size = part === 0 ? read.code(DC_LUMA, 9) : read.code(DC_CHROMA, 10);
            if (size > 0) {
                const value = read.bits(size);
                dc[part] += value >> (size - 1) ? value : value - (1 << size) + 1;
            }
            block[0] = dc[part] * (8 >> picture.precision);
            for (let i = 1; ; i++) {
                const index = read.code(codes, 16);
                if (index === END) break;
                let run;
                let level;
                if (index === ESCAPE) {
                    run = read.bits(6);
                    if (film.two) level = read.bits(12) << 20 >> 20;
                    else {
                        level = read.bits(8) << 24 >> 24;
                        if (level === 0) level = read.bits(8);
                        else if (level === -128) level = read.bits(8) - 256;
                    }
                } else {
                    ({ run, level } = EVENTS[index]);
                    if (read.bits(1)) level = -level;
                }
                i += run;
                if (i > 63) throw new Error('mpeg2: too many');
                const to = scan[i];
                let value = (Math.abs(level) * quant * matrix[to]) >> (film.two ? 4 : 3);
                if (!film.two && value > 0) value = (value - 1) | 1;
                block[to] = level < 0 ? -value : value;
            }
            putBlock(block, plane, at, lines);
        };
        // In MPEG-1 a slice may go on in the next lines.
        let place = line * columns - 1;
        const total = columns * film.rows;
        for (;;) {
            let step = 0;
            for (;;) {
                const index = read.code(INCREMENT, 11);
                if (index === 33) step += 33;
                else if (index < 33) {
                    step += index + 1;
                    break;
                } else if (index === 35) return;
            }
            place += step;
            if (place >= total) throw new Error('mpeg2: too long');
            const column = place % columns;
            const top = Math.floor(place / columns) * 16;
            const changes = read.bits(1) === 0;
            if (changes) read.skip(1);
            const fields = picture.eitherWay && read.bits(1) === 1;
            if (changes) quant = scaleOf(read.bits(5));
            const at = top * stride + column * 16;
            for (let i = 0; i < 4; i++) {
                readBlock(0, y, at + (i & 1) * 8 + (i >> 1) * (fields ? 1 : 8) * stride, fields ? 2 * stride : stride);
            }
            const small = top / 4 * stride + column * 8;
            readBlock(1, cb, small, stride / 2);
            readBlock(2, cr, small, stride / 2);
            if (read.peek(23) === 0) return;
        }
    };

    let done = 0;
    for (let at = startCode(data, () => true); at >= 0; at = startCode(data, () => true, at)) {
        const code = data[at - 1];
        const read = reader(data, at);
        if (code === 0xb3) {
            const width = read.bits(12);
            const height = read.bits(12);
            read.skip(4 + 4 + 18 + 1 + 10 + 1);
            film = { width, height, two: false, matrix: read.bits(1) ? readMatrix(read) : DEFAULT_MATRIX, chroma: 1 };
        } else if (code === 0xb5 && film !== null) {
            const kind = read.bits(4);
            if (kind === 1) {
                read.skip(9);
                film.two = true;
                film.chroma = read.bits(2);
                film.width |= read.bits(2) << 12;
                film.height |= read.bits(2) << 12;
            } else if (kind === 3 && read.bits(1)) film.matrix = readMatrix(read);
            else if (kind === 8 && picture !== null) {
                read.skip(16);
                picture.precision = read.bits(2);
                picture.structure = read.bits(2);
                read.skip(1);
                picture.eitherWay = read.bits(1) === 0 && picture.structure === 3;
                if (read.bits(1)) throw new Error('mpeg2: motion');
                picture.steps = read.bits(1) === 1;
                picture.format = read.bits(1);
                picture.vertical = read.bits(1) === 1;
            }
        } else if (code === 0x00) {
            // The second field of an interlaced film: one is enough.
            if (done > 0) break;
            read.skip(10);
            if (read.bits(3) !== 1) throw new Error('mpeg2: not a keyframe');
            picture = { precision: 0, structure: 3, eitherWay: false, steps: false, format: 0, vertical: false };
        } else if (code >= 0x01 && code <= 0xaf && film !== null && picture !== null) {
            if (planes === null) {
                if (film.chroma !== 1) throw new Error('mpeg2: colours');
                film.columns = (film.width + 15) >> 4;
                const stride = film.columns * 16;
                // Interlaced films have an even number of rows.
                const lines = ((film.height + 31) >> 5) * 32;
                film.rows = lines / 16;
                planes = {
                    width: film.width, height: film.height, stride,
                    y: new Uint8ClampedArray(stride * lines), cb: new Uint8ClampedArray(stride * lines / 4), cr: new Uint8ClampedArray(stride * lines / 4),
                };
            }
            if (code > film.rows) throw new Error('mpeg2: too tall');
            slice(read, code - 1);
            done += 1;
        }
    }
    if (done === 0) throw new Error('mpeg2: no picture');
    if (picture.structure !== 3) {
        // One field: each line twice.
        [[planes.y, planes.stride], [planes.cb, planes.stride / 2], [planes.cr, planes.stride / 2]].forEach(([plane, stride]) => {
            for (let line = plane.length / stride - 1; line > 0; line--) plane.copyWithin(line * stride, (line >> 1) * stride, ((line >> 1) + 1) * stride);
        });
    }
    return planes;
};
