const { analyzeAll } = require('../src/common/sourceIntelligence/rank');
const { playableOnly } = require('../src/common/sourceIntelligence/playable');

const caps = { avc: true, hevc: true, av1: false, vp9: true, hdr: false, dv: false, ac3: false, eac3: true, dts: false, truehd: false };
const tv = { kind: 'tv', transcodes: false };
const hash = (letter) => letter.repeat(40);
const torrent = (letter, title, extra = {}) => ({ infoHash: hash(letter), name: 'Torrentio\n1080p', description: title, ...extra });
const runtimeMs = 92 * 60 * 1000;
const letters = (items) => items.map((item) => item.stream.infoHash[0]).join('');
const list = (streams, options) => letters(playableOnly(analyzeAll(streams, caps, [], { runtimeMs, server: tv }), { server: tv, runtimeMs, ...options }));

describe('sources that would only fail', () => {
    const remux = torrent('a', 'Film.1080p.BDRemux.x264\n👤 5 💾 25 GB');
    const small = torrent('b', 'Film.1080p.x264.AAC\n👤 1 💾 700 MB');

    it('go when the seeders there are now cannot keep up with the film', () => {
        expect(list([remux, small], { counted: { [hash('a')]: 1, [hash('b')]: 1 } })).toBe('b');
        expect(list([remux, small], { counted: { [hash('a')]: 20, [hash('b')]: 0 } })).toBe('a');
    });

    it('stay when the addon lists many: the trackers asked may not know them', () => {
        const listed = torrent('f', 'Film.1080p.BDRemux.x264\n👤 80 💾 25 GB');
        expect(list([listed, small], { counted: { [hash('f')]: 1, [hash('b')]: 3 } })).toBe('fb');
    });

    it('stay while nobody counted them, or when all are weak', () => {
        expect(list([remux, small], { counted: {} })).toBe('ab');
        expect(list([remux], { counted: { [hash('a')]: 0 } })).toBe('a');
    });

    it('go even when opened last: it may never have started', () => {
        expect(list([{ ...remux, lastUsed: true }, small], { counted: { [hash('a')]: 1, [hash('b')]: 9 } })).toBe('b');
    });

    it('go when this TV cannot decode the picture and nothing converts it', () => {
        const av1 = torrent('c', 'Film.1080p.AV1.Opus\n👤 90 💾 2 GB');
        const dts = torrent('d', 'Film.1080p.x264.DTS\n👤 90 💾 2 GB');
        const xvid = torrent('e', 'Film.XviD.MP3\n👤 90 💾 700 MB');
        expect(list([av1, dts, xvid], {})).toBe('de');
        expect(list([av1, dts, xvid], { server: { kind: 'pc', transcodes: true } })).toBe('cde');
    });
});
