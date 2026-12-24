// The keyframes of an AVI (old series) with XviD, DivX or H.264 video: the
// index is at the end of the file, one entry per piece of sound or picture.
import { windowsVideo } from './mkv';
import { startCode } from './pictures';

const HEAD_BYTES = 64 * 1024;
const INDEX_BYTES = 16 * 1024 * 1024;

const text = (bytes, at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
const number = (bytes, at) => (bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16 | bytes[at + 3] << 24) >>> 0;

// read as in mkv.js. The streams ({ type, header, format }) and the pieces of
// each one; null for a file that is not an AVI with an index.
export const readAviParts = async (read) => {
    const head = await read(0, HEAD_BYTES);
    if (text(head, 0) !== 'RIFF' || text(head, 8) !== 'AVI ') return null;
    const streams = [];
    let movi = null;
    const walk = (from, to) => {
        let at = from;
        while (at + 12 <= Math.min(to, head.length) && movi === null) {
            const id = text(head, at);
            const size = number(head, at + 4);
            const body = at + 8;
            if (id === 'LIST' && text(head, body) === 'movi') movi = { at: body, end: body + size + (size & 1) };
            else if (id === 'LIST') walk(body + 4, body + size);
            else if (id === 'strh') streams.push({ type: text(head, body), header: head.slice(body, body + size), format: null });
            else if (id === 'strf' && streams.length > 0) streams[streams.length - 1].format = head.slice(body, body + size);
            at = body + size + (size & 1);
        }
    };
    walk(12, Infinity);
    if (movi === null) return null;
    const index = await read(movi.end, INDEX_BYTES, (bytes) => bytes.length >= 8 && (text(bytes, 0) !== 'idx1' || bytes.length >= 8 + number(bytes, 4)));
    if (index.length < 8 || text(index, 0) !== 'idx1') return null;
    const last = Math.min(index.length, 8 + number(index, 4)) - 16;
    // From the start of the file in some, from the "movi" in most.
    const base = number(index, 16) >= movi.at ? 0 : movi.at;
    // "00d": the pictures of the first stream; "01w": the sound of the second.
    const pieces = (name) => {
        const found = [];
        for (let at = 8; at <= last; at += 16) {
            if (text(index, at).slice(0, 3) !== name) continue;
            found.push({ key: (number(index, at + 4) & 16) !== 0, at: base + number(index, at + 8) + 8, size: number(index, at + 12) });
        }
        return found;
    };
    return { streams, pieces };
};

// Null for a file that is not an AVI of this kind.
export const readAviIndex = async (read) => {
    const parts = await readAviParts(read);
    if (parts === null) return null;
    const stream = parts.streams.findIndex(({ type }) => type === 'vids');
    if (stream < 0 || parts.streams[stream].format === null) return null;
    const { header, format } = parts.streams[stream];
    const frameMs = 1000 * number(header, 20) / number(header, 24);
    const kind = windowsVideo(format);
    if (!kind || !(frameMs > 0)) return null;
    const points = parts.pieces(`${String(stream).padStart(2, '0')}d`)
        .map(({ key, at, size }, frame) => ({ key, time: frame * frameMs, at, size }))
        .filter(({ key }) => key)
        .map(({ time, at, size }) => ({ time, at, size }));
    if (points.length === 0) return null;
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

const pointAt = (points, time) => {
    let point = points[0];
    points.forEach((other) => {
        if (other.time <= time && other.size > 0) point = other;
    });
    return point;
};
// When it is (ms), from the index alone.
export const aviKeyframeTime = ({ points }, time) => Math.round(pointAt(points, time).time);

// The keyframe at or before a moment (ms): { time, data }.
export const readAviKeyframe = async (read, { points, before }, time) => {
    const point = pointAt(points, time);
    const data = await read(point.at, point.size);
    if (data.length < point.size) throw new Error('no scene');
    if (!before) return { time: Math.round(point.time), data };
    const whole = new Uint8Array(before.length + data.length);
    whole.set(before);
    whole.set(data, before.length);
    return { time: Math.round(point.time), data: whole };
};

// The pieces of the first MP3 track: [{ time (s), at, size }]; null without one.
export const readAviSound = async (read) => {
    const parts = await readAviParts(read);
    if (parts === null) return null;
    const stream = parts.streams.findIndex(({ type, format }) => type === 'auds' && format && format[0] === 0x55 && format[1] === 0);
    if (stream < 0) return null;
    const { header } = parts.streams[stream];
    const scale = number(header, 20) / number(header, 24);
    const sampleSize = number(header, 44); // 0: a piece is one scale long whatever its size
    const chunks = [];
    let units = 0;
    parts.pieces(`${String(stream).padStart(2, '0')}w`).forEach(({ at, size }) => {
        chunks.push({ time: units * scale, at, size });
        units += sampleSize > 0 ? size / sampleSize : 1;
    });
    return chunks.length > 0 && scale > 0 ? chunks : null;
};
