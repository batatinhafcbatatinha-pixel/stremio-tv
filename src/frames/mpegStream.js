// Keyframes of MPEG-1 and MPEG-2 video in the files of DVDs and TV
// recordings (MPG, VOB, TS, M2TS). They have no index: the place of a moment
// is worked out from the file's size, and the first keyframe from there on is
// the scene.
import { startCode } from './pictures';

const HEAD_BYTES = 1024 * 1024;
const TAIL_BYTES = 1024 * 1024;
const SCENE_BYTES = 8 * 1024 * 1024;
const CHECK_BYTES = 256 * 1024;

const stamp = (bytes, at) => (((bytes[at] >> 1) & 7) * 1073741824 + (bytes[at + 1] << 22) + ((bytes[at + 2] >> 1) << 15) +
    (bytes[at + 3] << 7) + (bytes[at + 4] >> 1)) / 90;

// One packet of video: where its data begins and its moment (ms), or null.
const packet = (bytes, at) => {
    if ((bytes[at + 6] & 0xc0) === 0x80) {
        return { from: at + 9 + bytes[at + 8], time: bytes[at + 7] & 0x80 ? stamp(bytes, at + 9) : null };
    }
    let from = at + 6;
    while (bytes[from] === 0xff) from++;
    if ((bytes[from] & 0xc0) === 0x40) from += 2;
    const kind = bytes[from] >> 4;
    if (kind === 2) return { from: from + 5, time: stamp(bytes, from) };
    if (kind === 3) return { from: from + 10, time: stamp(bytes, from) };
    return { from: from + 1, time: null };
};
const isVideo = (bytes, at) => bytes[at] === 0 && bytes[at + 1] === 0 && bytes[at + 2] === 1 && (bytes[at + 3] & 0xf0) === 0xe0;

const collector = () => {
    const parts = [];
    const times = [];
    let size = 0;
    return {
        time: (time) => { if (time !== null) times.push({ at: size, time }); },
        add: (part) => {
            if (part.length === 0) return;
            parts.push(part);
            size += part.length;
        },
        video: () => {
            const data = new Uint8Array(size);
            let at = 0;
            parts.forEach((part) => {
                data.set(part, at);
                at += part.length;
            });
            return { data, times };
        },
    };
};

const fromProgram = (bytes) => {
    const out = collector();
    let at = 0;
    while (at + 14 < bytes.length) {
        if (bytes[at] !== 0 || bytes[at + 1] !== 0 || bytes[at + 2] !== 1 || bytes[at + 3] < 0xba) {
            at += 1;
            continue;
        }
        if (bytes[at + 3] === 0xba) {
            at += (bytes[at + 4] & 0xc0) === 0x40 ? 14 + (bytes[at + 13] & 7) : 12;
            continue;
        }
        const end = at + 6 + (bytes[at + 4] << 8 | bytes[at + 5]);
        if (isVideo(bytes, at)) {
            const { from, time } = packet(bytes, at);
            out.time(time);
            out.add(bytes.subarray(from, end));
        }
        at = end;
    }
    return out.video();
};

const PACKET = 188;
// Where the packets begin and how far apart they are (192 on Blu-ray).
const transport = (bytes) => {
    for (let at = 0; at < 192; at++) {
        for (const step of [PACKET, 192]) {
            if ([0, 1, 2, 3, 4].every((i) => bytes[at + i * step] === 0x47)) return { at, step };
        }
    }
    return null;
};
const fromTransport = (bytes, { at: first, step }) => {
    const out = collector();
    let film = null;
    for (let at = first; at + PACKET <= bytes.length; at += step) {
        if (bytes[at] !== 0x47) continue;
        const id = (bytes[at + 1] & 0x1f) << 8 | bytes[at + 2];
        const has = bytes[at + 3] >> 4 & 3;
        if (!(has & 1) || (film !== null && id !== film)) continue;
        const from = at + 4 + (has & 2 ? 1 + bytes[at + 4] : 0);
        const end = at + PACKET;
        if (from >= end) continue;
        if (bytes[at + 1] & 0x40) {
            if (!isVideo(bytes, from)) continue;
            film = id;
            const begins = packet(bytes, from);
            out.time(begins.time);
            out.add(bytes.subarray(begins.from, end));
        } else if (film !== null) out.add(bytes.subarray(from, end));
    }
    return out.video();
};
const videoOf = (bytes) => {
    const packets = transport(bytes);
    return packets ? fromTransport(bytes, packets) : fromProgram(bytes);
};

const nextPicture = (data, from) => startCode(data, (code) => code === 0 || code === 0xb3 || code === 0xb8, from);
// The first whole keyframe: { time, data }; null until it is all there.
const keyframeIn = (bytes) => {
    const { data, times } = videoOf(bytes);
    for (let at = startCode(data, (code) => code === 0); at >= 0; at = startCode(data, (code) => code === 0, at)) {
        if ((data[at + 1] >> 3 & 7) !== 1) continue;
        const end = nextPicture(data, at);
        if (end < 0) return null;
        const own = times.filter((item) => item.at <= at).pop() || times[0];
        return { time: own ? own.time : null, data: data.subarray(at - 4, end - 4) };
    }
    return null;
};

// read as in mkv.js; size: the file's. Null for a file of another kind.
export const readMpegIndex = async (read, size) => {
    const start = await read(0, HEAD_BYTES, (bytes) => bytes.length >= 1024 && transport(bytes) === null &&
        !(bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0xba));
    const { data, times } = videoOf(start);
    const sequence = startCode(data, (code) => code === 0xb3);
    const until = sequence < 0 ? -1 : startCode(data, (code) => code === 0 || code === 0xb8, sequence);
    if (until < 0 || times.length === 0) return null;
    const tail = videoOf(await read(Math.max(0, size - TAIL_BYTES), TAIL_BYTES)).times;
    const from = Math.min(...times.slice(0, 8).map((item) => item.time));
    const length = tail.length > 0 ? tail[tail.length - 1].time - from : 0;
    // A clock that starts over in the middle (joined recordings) tells nothing.
    if (!(length > 0)) return null;
    return { size, from, length, description: data.slice(sequence - 4, until - 4) };
};

export const readMpegKeyframe = async (read, index, time) => {
    const at = Math.max(0, Math.min(index.size - CHECK_BYTES, Math.floor(index.size * time / index.length)));
    let found = null;
    let checked = 0;
    const look = (bytes) => {
        if (bytes.length - checked < CHECK_BYTES) return false;
        checked = bytes.length;
        found = keyframeIn(bytes);
        return found !== null;
    };
    const bytes = await read(at, SCENE_BYTES, look);
    if (!found) found = keyframeIn(bytes);
    if (!found) throw new Error('no scene');
    return { time: found.time === null ? Math.round(time) : Math.max(0, Math.round(found.time - index.from)), data: found.data };
};
