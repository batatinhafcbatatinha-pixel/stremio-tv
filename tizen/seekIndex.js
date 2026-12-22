// Where in the file a moment of the film is, from the file's own index (the
// Cues of a Matroska, the sample tables of an MP4). AVPlay.seekTo blocks the
// whole app until the first bytes of the new place are here (0.3 s when they
// were, up to 3.3 s when the swarm had to bring them), so they are fetched
// while the viewer still looks at the scene strip.
const HEAD = 64 * 1024;
const MAX_INDEX = 24 * 1024 * 1024;

// -- Matroska ---------------------------------------------------------------

// An element at `at`: { id, at, start, end } (its content), or null. An unknown
// size (all ones: live recordings) runs to the end of the file.
function element(data, at) {
    if (at >= data.length || !data[at]) return null;
    const idLength = Math.clz32(data[at]) - 23;
    if (idLength > 4 || at + idLength >= data.length) return null;
    const id = data.readUIntBE(at, idLength);
    const sizeAt = at + idLength;
    if (!data[sizeAt]) return null;
    const length = Math.clz32(data[sizeAt]) - 23;
    if (sizeAt + length > data.length) return null;
    let size = data[sizeAt] & ((1 << (8 - length)) - 1);
    let unknown = size === (1 << (8 - length)) - 1;
    for (let i = 1; i < length; i++) {
        size = size * 256 + data[sizeAt + i];
        if (data[sizeAt + i] !== 255) unknown = false;
    }
    const start = sizeAt + length;
    return { id, at, start, end: unknown ? Infinity : start + size };
}

function children(data, start, end, visit) {
    let at = start;
    while (at < Math.min(end, data.length)) {
        const child = element(data, at);
        if (!child || visit(child) === false) return;
        at = child.end;
    }
}

function number(data, { start, end }) {
    let value = 0;
    for (let i = start; i < Math.min(end, data.length); i++) value = value * 256 + data[i];
    return value;
}

function matroska(head, read) {
    const ebml = element(head, 0);
    const segment = ebml && element(head, ebml.end);
    if (!segment || segment.id !== 0x18538067) return Promise.resolve(null);
    let scale = 1000000;
    let video = null;
    let cuesAt = null;
    children(head, segment.start, segment.end, (part) => {
        if (part.id === 0x1C53BB6B) cuesAt = part.at - segment.start;
        if (part.id === 0x114D9B74) children(head, part.start, part.end, (seek) => {
            let id = 0;
            let position = 0;
            children(head, seek.start, seek.end, (field) => {
                if (field.id === 0x53AB) id = number(head, field);
                if (field.id === 0x53AC) position = number(head, field);
            });
            if (id === 0x1C53BB6B) cuesAt = position;
        });
        if (part.id === 0x1549A966) children(head, part.start, part.end, (field) => {
            if (field.id === 0x2AD7B1) scale = number(head, field) || scale;
        });
        if (part.id === 0x1654AE6B) children(head, part.start, part.end, (track) => {
            let id = 0;
            let type = 0;
            children(head, track.start, track.end, (field) => {
                if (field.id === 0xD7) id = number(head, field);
                if (field.id === 0x83) type = number(head, field);
            });
            if (type === 1 && video === null) video = id;
        });
    });
    if (cuesAt === null) return Promise.resolve(null);
    const at = segment.start + cuesAt;
    return read(at, 12).then((start) => {
        const cues = element(start, 0);
        if (!cues || cues.id !== 0x1C53BB6B || !(cues.end <= MAX_INDEX)) return null;
        return read(at, cues.end);
    }).then((data) => {
        if (!data) return null;
        const times = [];
        const offsets = [];
        const cues = element(data, 0);
        children(data, cues.start, cues.end, (point) => {
            let time = 0;
            children(data, point.start, point.end, (field) => {
                if (field.id === 0xB3) time = number(data, field);
                if (field.id !== 0xB7) return;
                let track = 0;
                let position = null;
                children(data, field.start, field.end, (value) => {
                    if (value.id === 0xF7) track = number(data, value);
                    if (value.id === 0xF1) position = number(data, value);
                });
                if (position === null || (video !== null && track !== video)) return;
                times.push(time * scale / 1e6);
                offsets.push(segment.start + position);
            });
        });
        return times.length ? { times, offsets } : null;
    });
}

// -- MP4 --------------------------------------------------------------------

function box(data, at) {
    if (at + 16 > data.length) return null;
    let size = data.readUInt32BE(at);
    let header = 8;
    if (size === 1) {
        size = data.readUInt32BE(at + 8) * 4294967296 + data.readUInt32BE(at + 12);
        header = 16;
    }
    if (size && size < header) return null;
    return { type: data.toString('latin1', at + 4, at + 8), start: at + header, end: size ? at + size : Infinity };
}

function boxes(data, from, to) {
    const found = {};
    for (let at = from; at + 8 <= to;) {
        const size = data.readUInt32BE(at);
        if (size < 8) break;
        const type = data.toString('latin1', at + 4, at + 8);
        (found[type] || (found[type] = [])).push({ start: at + 8, end: Math.min(to, at + size) });
        at += size;
    }
    return found;
}

function tables(data) {
    const moov = boxes(data, 0, data.length);
    for (const trak of moov.trak || []) {
        const mdia = boxes(data, trak.start, trak.end).mdia;
        const media = mdia && boxes(data, mdia[0].start, mdia[0].end);
        if (!media || !media.hdlr || !media.mdhd || !media.minf) continue;
        if (data.toString('latin1', media.hdlr[0].start + 8, media.hdlr[0].start + 12) !== 'vide') continue;
        const mdhd = media.mdhd[0].start;
        const timescale = data.readUInt32BE(mdhd + (data[mdhd] === 1 ? 20 : 12));
        const minf = boxes(data, media.minf[0].start, media.minf[0].end);
        const stbl = minf.stbl && boxes(data, minf.stbl[0].start, minf.stbl[0].end);
        const place = stbl && (stbl.stco || stbl.co64);
        if (!place || !stbl.stts || !stbl.stsc || !timescale) return null;
        const wide = !stbl.stco;
        const word = (table, i) => data.readUInt32BE(table[0].start + 4 + i * 4);
        const chunks = word(place, 0);
        const chunkAt = (i) => (wide ? word(place, 1 + i * 2) * 4294967296 + word(place, 2 + i * 2) : word(place, 1 + i));
        // Keyframes (every sample when there is no stss), one a second at most.
        const keys = stbl.stss ? word(stbl.stss, 0) : 0;
        const times = [];
        const offsets = [];
        let run = 0; // stts
        let runFirst = 0;
        let runTime = 0;
        let group = 0; // stsc
        let groupFirst = 0;
        const runs = word(stbl.stts, 0);
        const groups = word(stbl.stsc, 0);
        const samples = (() => {
            let total = 0;
            for (let i = 0; i < runs; i++) total += word(stbl.stts, 1 + i * 2);
            return total;
        })();
        for (let k = 0; k < (keys || samples); k++) {
            const sample = keys ? word(stbl.stss, 1 + k) - 1 : k;
            while (run < runs - 1 && sample >= runFirst + word(stbl.stts, 1 + run * 2)) {
                runFirst += word(stbl.stts, 1 + run * 2);
                runTime += word(stbl.stts, 1 + run * 2) * word(stbl.stts, 2 + run * 2);
                run++;
            }
            const time = (runTime + (sample - runFirst) * word(stbl.stts, 2 + run * 2)) * 1000 / timescale;
            if (times.length && time - times[times.length - 1] < 1000) continue;
            for (;;) {
                if (group >= groups - 1) break;
                const inGroup = (word(stbl.stsc, 4 + group * 3) - word(stbl.stsc, 1 + group * 3)) * word(stbl.stsc, 2 + group * 3);
                if (sample < groupFirst + inGroup) break;
                groupFirst += inGroup;
                group++;
            }
            const chunk = word(stbl.stsc, 1 + group * 3) - 1 + Math.floor((sample - groupFirst) / word(stbl.stsc, 2 + group * 3));
            if (chunk >= chunks) break;
            let offset = chunkAt(chunk);
            // The samples before it in the chunk.
            const fixed = stbl.stsz ? word(stbl.stsz, 0) : 0;
            for (let i = sample - (sample - groupFirst) % word(stbl.stsc, 2 + group * 3); stbl.stsz && i < sample; i++) offset += fixed || word(stbl.stsz, 2 + i);
            times.push(time);
            offsets.push(offset);
        }
        return times.length ? { times, offsets } : null;
    }
    return null;
}

function mp4(length, read) {
    const next = (at, left) => {
        if (!left || at + 16 > length) return Promise.resolve(null);
        return read(at, 16).then((data) => {
            const found = box(data, 0);
            if (!found) return null;
            if (found.type !== 'moov') return found.end === Infinity ? null : next(at + found.end, left - 1);
            if (found.end > MAX_INDEX) return null;
            return read(at + found.start, found.end - found.start).then(tables);
        });
    };
    return next(0, 20);
}

// read(start, length): a promise of those bytes. Gives { times (ms), offsets },
// or null when the file has no index this reads.
function readIndex(length, read) {
    return read(0, Math.min(HEAD, length)).then((head) => {
        if (head.length > 4 && head.readUInt32BE(0) === 0x1A45DFA3) return matroska(head, read);
        if (head.length > 16 && head.toString('latin1', 4, 8) === 'ftyp') return mp4(length, read);
        return null;
    });
}

// The byte of the first keyframe at or after `time` (ms), the last one past the
// end. AVPlay lands on that one, up to 10 s later on Dune, never on the one
// before (all seeks measured on the Samsung, MKV and MP4).
function offsetAt(index, time) {
    let low = 0;
    let high = index.times.length - 1;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (index.times[middle] >= time) high = middle;
        else low = middle + 1;
    }
    return index.offsets[low];
}

module.exports = { readIndex, offsetAt };
