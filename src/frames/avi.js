// The keyframes of an AVI (old series) with XviD, DivX or H.264 video: the
// index is at the end of the file, one entry per piece of sound or picture.
import { windowsVideo } from './mkv';
import { startCode } from './pictures';

const HEAD_BYTES = 64 * 1024;
const INDEX_BYTES = 16 * 1024 * 1024;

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
                    video = { stream: streams, frameMs: 1000 * number(head, body + 20) / number(head, body + 24), kind: undefined };
                }
                streams += 1;
            } else if (id === 'strf' && video !== null && video.kind === undefined) {
                video.kind = windowsVideo(head.slice(body, body + size));
            }
            at = body + size + (size & 1);
        }
    };
    walk(12, Infinity);
    if (movi === null || video === null || !video.kind || !(video.frameMs > 0)) return null;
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
    const { kind } = video;
    if (kind.codec === 'divx3') return { points, config: kind };
    // Said once in many files: beside the codec's name or in the first picture.
    const says = (data) => startCode(data, kind.codec === 'mpeg4' ? (code) => code >= 0x20 && code <= 0x2f : (code) => (code & 0x9f) === 7);
    let { description } = kind;
    let at = says(description);
    if (at < 0) {
        description = await read(points[0].at, points[0].size);
        at = says(description);
    }
    if (at < 0) return null;
    if (kind.codec === 'mpeg4') return { points, config: { codec: 'mpeg4', description } };
    const hex = (value) => value.toString(16).padStart(2, '0');
    const picture = startCode(description, (code) => (code & 0x9f) === 5 || (code & 0x9f) === 1);
    return {
        points,
        config: { codec: `avc1.${hex(description[at])}${hex(description[at + 1])}${hex(description[at + 2])}` },
        before: description.slice(at - 4, picture < 0 ? undefined : picture - 4),
    };
};

// The keyframe at or before a moment (ms): { time, data }.
export const readAviKeyframe = async (read, { points, before }, time) => {
    let point = points[0];
    points.forEach((other) => {
        if (other.time <= time && other.size > 0) point = other;
    });
    const data = await read(point.at, point.size);
    if (data.length < point.size) throw new Error('no scene');
    if (!before) return { time: Math.round(point.time), data };
    const whole = new Uint8Array(before.length + data.length);
    whole.set(before);
    whole.set(data, before.length);
    return { time: Math.round(point.time), data: whole };
};
