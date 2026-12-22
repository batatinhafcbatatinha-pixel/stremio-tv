const { readKeyframe, readKeyframeIndex } = require('../src/frames/mkv');

const bytes = (value, size) => Array.from({ length: size }, (_, i) => Math.floor(value / Math.pow(256, size - 1 - i)) % 256);
const el = (id, ...parts) => {
    const body = [].concat(...parts);
    const idBytes = bytes(id, id > 0xFFFFFF ? 4 : id > 0xFFFF ? 3 : id > 0xFF ? 2 : 1);
    return idBytes.concat([0x40 | body.length >> 8, body.length & 255], body);
};
const text = (value) => Array.from(value, (char) => char.charCodeAt(0));

// A film of two clusters: sound first, then the keyframe, its first two
// bytes stripped as mkvmerge does; the second cluster uses a block group.
const film = () => {
    const track = el(0xAE, el(0xD7, [1]), el(0x83, [1]), el(0x86, text('V_MPEG4/ISO/AVC')), el(0x63A2, [1, 0x64, 0, 0x28]),
        el(0xE0, el(0xB0, bytes(1920, 2)), el(0xBA, bytes(1080, 2))),
        el(0x6D80, el(0x6240, el(0x5034, el(0x4254, [3]), el(0x4255, [0, 0])))));
    const tracks = el(0x1654AE6B, track);
    const sound = el(0xA3, [0x82, 0, 0, 0, 5, 5, 5]);
    const one = el(0x1F43B675, el(0xE7, [0]), sound, el(0xA3, [0x81, 0, 0, 0x80, 7, 8]));
    const two = el(0x1F43B675, el(0xE7, [10]), sound, el(0xA0, el(0xA1, [0x81, 0, 0, 0, 9, 10])));
    const head = (cuesAt) => el(0x114D9B74, el(0x4DBB, el(0x53AB, bytes(0x1C53BB6B, 4)), el(0x53AC, bytes(cuesAt, 4))));
    const first = head(0).length + tracks.length;
    const second = first + one.length;
    const cue = (time, at, relative) => el(0xBB, el(0xB3, bytes(time, 2)), el(0xB7, el(0xF7, [1]), el(0xF1, bytes(at, 2)), relative));
    const cues = el(0x1C53BB6B, cue(0, first, []), cue(10000, second, el(0xF0, [4])));
    const body = [].concat(head(second + two.length), tracks, one, two, cues);
    return Uint8Array.from(el(0x1A45DFA3, [0]).concat(el(0x18538067, body)));
};

const reader = (file, step = 3) => jest.fn(async (start, length, enough) => {
    let size = 0;
    const all = file.slice(start, start + length);
    while (size < all.length) {
        size = Math.min(all.length, size + step);
        if (enough && enough(all.slice(0, size))) break;
    }
    return all.slice(0, size);
});

describe('keyframes of an MKV', () => {
    it('finds the keyframe before a moment and stops reading at its end', async () => {
        const read = reader(film());
        const index = await readKeyframeIndex(read);
        expect(index.config).toMatchObject({ codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080 });
        const one = await readKeyframe(read, index, 9999);
        expect([one.time, Array.from(one.data)]).toEqual([0, [0, 0, 7, 8]]);
        const two = await readKeyframe(read, index, 12000);
        expect([two.time, Array.from(two.data)]).toEqual([10000, [0, 0, 9, 10]]);
        const sizes = await Promise.all(read.mock.results.slice(2).map((result) => result.value));
        sizes.forEach((data) => expect(data.length).toBeLessThan(60));
    });

    it('leaves other files to the general reader', async () => {
        expect(await readKeyframeIndex(reader(Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112])))).toBeNull();
    });
});
