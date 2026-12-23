// The keyframes of an AVI with XviD or DivX video (old series): the index is
// at the end of the file, one entry per piece of sound or picture.
import { decodeKeyframe, readHeader } from './xvid';

const HEAD_BYTES = 64 * 1024;
const INDEX_BYTES = 16 * 1024 * 1024;
const CODECS = /^(xvid|divx|dx50|mp4v|fmp4|3iv2|rmp4)$/i;

const text = (bytes, at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
const number = (bytes, at) => (bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16 | bytes[at + 3] << 24) >>> 0;

// read as in mkv.js. Null for a file that is not an AVI of this kind.
export const readAviIndex = async (read) => {
    const head = await read(0, HEAD_BYTES);
    if (text(head, 0) !== 'RIFF' || text(head, 8) !== 'AVI ') return null;
    let video = null;
    let streams = 0;
    let movi = null;
    const walk = (from, to) => {
        let at = from;
        while (at + 12 <= Math.min(to, head.length) && movi === null) {
            const id = text(head, at);
            const size = number(head, at + 4);
            const body = at + 8;
            if (id === 'LIST' && text(head, body) === 'movi') movi = { at: body, end: body + size + (size & 1) };
            else if (id === 'LIST') walk(body + 4, body + size);
            else if (id === 'strh') {
                if (text(head, body) === 'vids' && video === null) {
                    video = { stream: streams, frameMs: 1000 * number(head, body + 20) / number(head, body + 24), codec: null };
                }
                streams += 1;
            } else if (id === 'strf' && video !== null && video.codec === null) {
                video.codec = text(head, body + 16);
                video.extra = head.slice(body + 40, body + size);
            }
            at = body + size + (size & 1);
        }
    };
    walk(12, Infinity);
    if (movi === null || video === null || !CODECS.test(video.codec) || !(video.frameMs > 0)) return null;
    const index = await read(movi.end, INDEX_BYTES, (bytes) => bytes.length >= 8 && (text(bytes, 0) !== 'idx1' || bytes.length >= 8 + number(bytes, 4)));
    if (index.length < 8 || text(index, 0) !== 'idx1') return null;
    const points = [];
    const name = String(video.stream).padStart(2, '0') + 'd';
    const last = Math.min(index.length, 8 + number(index, 4)) - 16;
    // From the start of the file in some, from the "movi" in most.
    const base = number(index, 16) >= movi.at ? 0 : movi.at;
    let frame = 0;
    for (let at = 8; at <= last; at += 16) {
        if (text(index, at).slice(0, 3) !== name) continue;
        if (number(index, at + 4) & 16) points.push({ time: frame * video.frameMs, at: base + number(index, at + 8) + 8, size: number(index, at + 12) });
        frame += 1;
    }
    if (points.length === 0) return null;
    return { points, header: readHeader(video.extra) };
};

// The keyframe at or before a moment (ms): { time, picture }.
export const readAviKeyframe = async (read, index, time) => {
    const get = async (point) => {
        const data = await read(point.at, point.size);
        if (data.length < point.size) throw new Error('no scene');
        return data;
    };
    let point = index.points[0];
    index.points.forEach((other) => {
        if (other.time <= time && other.size > 0) point = other;
    });
    // Some files only say the size of the picture once, in the first one.
    const data = await get(point);
    if (index.header === null) index.header = readHeader(data) || readHeader(await get(index.points[0]));
    return { time: Math.round(point.time), picture: decodeKeyframe(data, index.header) };
};
