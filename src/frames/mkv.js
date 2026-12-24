// The keyframes of a Matroska film, reading as little as possible: the index
// (cues) once, then only the bytes up to the end of one keyframe. On a
// torrent every range asked for is a wait, and the general reader
// (mediabunny) took 3 times as long on the Samsung.
const IDS = {
    segment: 0x18538067, seekHead: 0x114D9B74, seek: 0x4DBB, seekId: 0x53AB, seekPosition: 0x53AC,
    info: 0x1549A966, scale: 0x2AD7B1,
    tracks: 0x1654AE6B, track: 0xAE, number: 0xD7, type: 0x83, codec: 0x86, codecPrivate: 0x63A2,
    video: 0xE0, width: 0xB0, height: 0xBA, colour: 0x55B0, transfer: 0x55BA,
    encodings: 0x6D80, encoding: 0x6240, compression: 0x5034, algorithm: 0x4254, settings: 0x4255,
    cues: 0x1C53BB6B, point: 0xBB, time: 0xB3, positions: 0xB7, cueTrack: 0xF7, cluster: 0xF1, relative: 0xF0,
    group: 0xA0, block: 0xA1, simpleBlock: 0xA3,
};
const HEAD_BYTES = 512 * 1024;
const CUES_BYTES = 8 * 1024 * 1024;
const FRAME_BYTES = 12 * 1024 * 1024;

const varint = (bytes, at, keepMarker) => {
    const first = bytes[at];
    let length = 1;
    let marker = 128;
    while (length <= 8 && !(first & marker)) {
        marker >>= 1;
        length += 1;
    }
    if (length > 8 || at + length > bytes.length) return null;
    let value = keepMarker ? first : first & (marker - 1);
    let unknown = (first & (marker - 1)) === marker - 1;
    for (let i = 1; i < length; i++) {
        value = value * 256 + bytes[at + i];
        if (bytes[at + i] !== 255) unknown = false;
    }
    return { value, length, unknown };
};
// { id, at (its data), end } of the element at a position; null when cut.
const element = (bytes, at) => {
    const id = at < bytes.length ? varint(bytes, at, true) : null;
    const size = id && varint(bytes, at + id.length, false);
    if (!size) return null;
    const start = at + id.length + size.length;
    return { id: id.value, at: start, end: size.unknown ? Infinity : start + size.value };
};
const children = (bytes, { at, end }) => {
    const found = [];
    let position = at;
    while (position < Math.min(end, bytes.length)) {
        const child = element(bytes, position);
        if (!child) break;
        found.push(child);
        position = child.end;
    }
    return found;
};
const child = (bytes, parent, id) => (parent ? children(bytes, parent).find((item) => item.id === id) : undefined);
const number = (bytes, item, missing = null) => {
    if (!item) return missing;
    let value = 0;
    for (let i = item.at; i < item.end; i++) value = value * 256 + bytes[i];
    return value;
};
const slice = (bytes, item) => bytes.slice(item.at, item.end);

const hex = (value) => value.toString(16);
const codecName = (id, config) => {
    if (id === 'V_MPEG4/ISO/AVC') return `avc1.${[1, 2, 3].map((i) => hex(config[i]).padStart(2, '0')).join('')}`;
    // Only told apart from the others: libheif decodes it.
    if (id === 'V_MPEGH/ISO/HEVC') return 'hvc1';
    // Decoded by the app itself (xvid.js, divx3.js, mpeg2.js).
    if (/^V_MPEG4\/ISO\/(SP|ASP|AP)$/.test(id)) return 'mpeg4';
    if (/^V_MPEG[12]$/.test(id)) return 'mpeg2';
    if (id === 'V_MPEG4/MS/V3') return 'divx3';
    return null;
};
// Video as an AVI has it: a header of 40 bytes with its size and name, then
// its own data. Null for a kind the app doesn't decode.
const windowsVideo = (header) => {
    if (header.length < 40) return null;
    const view = new DataView(header.buffer, header.byteOffset, header.length);
    const name = String.fromCharCode.apply(null, header.slice(16, 20));
    const codec = /^(xvid|divx|dx50|mp4v|fmp4|3iv2|rmp4)$/i.test(name) ? 'mpeg4' :
        /^(div[3-6]|mp43|mpg3|ap41|col1)$/i.test(name) ? 'divx3' : /^(h264|x264|avc1)$/i.test(name) ? 'h264' : null;
    if (codec === null) return null;
    return { codec, description: header.slice(40), codedWidth: view.getInt32(4, true), codedHeight: Math.abs(view.getInt32(8, true)) };
};

// read(start, length, enough): the bytes from `start`, stopping as soon as
// enough(bytes) says so. Resolves null for a file this cannot index.
const readKeyframeIndex = async (read) => {
    const head = await read(0, HEAD_BYTES);
    const ebml = element(head, 0);
    if (!ebml || ebml.id !== 0x1A45DFA3) return null;
    const segment = element(head, ebml.end);
    if (!segment || segment.id !== IDS.segment) return null;
    const top = children(head, segment);
    const part = (id) => top.find((item) => item.id === id && item.end <= head.length);
    const seek = part(IDS.seekHead);
    const cuesSeek = seek && children(head, seek).find((item) => item.id === IDS.seek && number(head, child(head, item, IDS.seekId)) === IDS.cues);
    const track = part(IDS.tracks) && children(head, part(IDS.tracks)).find((item) => item.id === IDS.track && number(head, child(head, item, IDS.type)) === 1);
    if (!cuesSeek || !track) return null;
    const configItem = child(head, track, IDS.codecPrivate);
    const codecId = String.fromCharCode.apply(null, slice(head, child(head, track, IDS.codec))).replace(/\0+$/, '');
    let config = configItem ? slice(head, configItem) : new Uint8Array(0);
    let codec = codecName(codecId, config);
    const old = codecId === 'V_MS/VFW/FOURCC' ? windowsVideo(config) : null;
    if (old && old.codec !== 'h264') {
        codec = old.codec;
        config = old.description;
    }
    if (!codec || (config.length === 0 && !/^(mpeg|divx)/.test(codec))) return null;
    // Some files drop the bytes every frame starts with, and note them here.
    let prefix = new Uint8Array(0);
    const encodings = child(head, track, IDS.encodings);
    if (encodings) {
        const compression = child(head, child(head, encodings, IDS.encoding), IDS.compression);
        if (!compression || number(head, child(head, compression, IDS.algorithm), 0) !== 3) return null;
        const settings = child(head, compression, IDS.settings);
        if (settings) prefix = slice(head, settings);
    }
    const video = child(head, track, IDS.video);
    const trackNumber = number(head, child(head, track, IDS.number));
    const scale = number(head, child(head, part(IDS.info), IDS.scale), 1000000) / 1000000;

    const cues = await read(segment.at + number(head, child(head, cuesSeek, IDS.seekPosition)), CUES_BYTES, (bytes) => {
        const item = element(bytes, 0);
        return item !== null && bytes.length >= item.end;
    });
    const list = element(cues, 0);
    if (!list || list.id !== IDS.cues) return null;
    const points = [];
    children(cues, list).forEach((point) => {
        if (point.id !== IDS.point) return;
        const time = number(cues, child(cues, point, IDS.time));
        children(cues, point).forEach((item) => {
            if (item.id !== IDS.positions || number(cues, child(cues, item, IDS.cueTrack)) !== trackNumber) return;
            points.push({
                time: time * scale,
                cluster: segment.at + number(cues, child(cues, item, IDS.cluster)),
                relative: number(cues, child(cues, item, IDS.relative)),
            });
        });
    });
    if (points.length === 0) return null;
    return {
        points, prefix, trackNumber,
        hdr: number(head, child(head, child(head, video, IDS.colour), IDS.transfer)) === 16,
        config: {
            codec, description: config,
            codedWidth: number(head, child(head, video, IDS.width)), codedHeight: number(head, child(head, video, IDS.height)),
        },
    };
};

// The frame's bytes once they are all there; null until then.
const frameIn = (bytes, { trackNumber, prefix }, point) => {
    const cluster = element(bytes, 0);
    if (!cluster) return null;
    let at = cluster.at + (point.relative || 0);
    while (at < bytes.length) {
        const item = element(bytes, at);
        if (!item) return null;
        const complete = bytes.length >= item.end;
        if (item.id === IDS.group && !complete) return null;
        const block = item.id === IDS.simpleBlock ? item : item.id === IDS.group ? child(bytes, item, IDS.block) : null;
        const track = block && varint(bytes, block.at, false);
        if (track && track.value === trackNumber) {
            if (!complete) return null;
            const data = bytes.subarray(block.at + track.length + 3, block.end);
            const frame = new Uint8Array(prefix.length + data.length);
            frame.set(prefix);
            frame.set(data, prefix.length);
            return frame;
        }
        at = item.end;
    }
    return null;
};

const pointAt = (index, time) => {
    let point = index.points[0];
    index.points.forEach((other) => {
        if (other.time <= time && other.time >= point.time) point = other;
    });
    return point;
};
// When it is (ms), from the index alone.
const keyframeTime = (index, time) => Math.round(pointAt(index, time).time);

// The keyframe at or before a moment (ms): { time, data }.
const readKeyframe = async (read, index, time) => {
    const point = pointAt(index, time);
    let data = null;
    await read(point.cluster, FRAME_BYTES, (bytes) => {
        data = frameIn(bytes, index, point);
        return data !== null;
    });
    if (!data) throw new Error('no scene');
    return { time: Math.round(point.time), data };
};

module.exports = { readKeyframeIndex, readKeyframe, keyframeTime, windowsVideo };
