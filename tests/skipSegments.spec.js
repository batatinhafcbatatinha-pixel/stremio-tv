import { parseEpisodeId, mergeSegments, fromSkipDb, skipTarget, offerAt, skipDbUrl } from '../src/player/skipSegments';

describe('skip segments', () => {
    const segments = mergeSegments(
        [{ type: 'intro', start: 60000, end: 120000 }],
        [{ type: 'intro', start: 1, end: 2 }, { type: 'recap', start: 0, end: 58000 }, { type: 'outro', start: 3000000, end: 3100000 }],
    );

    it('reads episode ids and builds the TheIntroDB address', () => {
        expect(parseEpisodeId('tt8014982:1:2')).toEqual({ imdb: 'tt8014982', season: 1, episode: 2 });
        expect(parseEpisodeId('tt1')).toBe(null);
        expect(skipDbUrl({ imdb: 'tt1', season: 1, episode: 2 }, 3521542)).toBe('https://api.skipdb.tv/api/segments?imdb_id=tt1&season=1&episode=2&duration=3522');
    });

    it('keeps the first source of each type and reads TheIntroDB', () => {
        expect(segments.map((segment) => segment.type)).toEqual(['recap', 'intro', 'outro']);
        expect(segments[1].start).toBe(60000);
        expect(fromSkipDb({ segments: { intro: { start_ms: 1000, end_ms: 50000 }, outro: { match: 'out-of-range' } } })).toEqual([{ type: 'intro', start: 1000, end: 50000, source: 'theintrodb', confidence: null }]);
    });

    it('skips a recap and the intro right after it at once', () => {
        expect(skipTarget(segments, 10000)).toEqual({ from: 0, to: 120000, type: 'intro' });
        expect(skipTarget(segments, 70000)).toEqual({ from: 60000, to: 120000, type: 'intro' });
    });

    it('offers skip, then next episode in the credits', () => {
        expect(offerAt(segments, 70000, true).kind).toBe('skip');
        expect(offerAt(segments, 70000, true, { intro: true })).toBe(null);
        expect(offerAt(segments, 500000, true)).toBe(null);
        expect(offerAt(segments, 3050000, true).kind).toBe('next');
        expect(offerAt(segments, 3050000, false)).toBe(null);
    });
});

describe('seek frames', () => {
    const { stripTimes, backgroundTimes, toBucket } = require('../src/player/seekFrames');
    it('keeps strip scenes inside the video', () => {
        expect(stripTimes(5000, 10000, 60000)).toEqual([null, 5000, 15000]);
        expect(stripTimes(30000, 30000, 50000)).toEqual([0, 30000, null]);
    });
    it('fetches ahead first in the background', () => {
        expect(backgroundTimes(130000, 300000)).toEqual([180000, 240000, 120000, 60000, 0]);
        expect(toBucket(12345)).toBe(12000);
    });
});

describe('tech info', () => {
    const { resolutionName, bytes, bufferedAhead, container, codecName } = require('../src/player/techInfo');
    it('names what is playing', () => {
        expect(resolutionName(1920, 800)).toBe('1920 × 800 (1080p)');
        expect(resolutionName(3840, 2160)).toBe('3840 × 2160 (4K)');
        expect(resolutionName(0, 0)).toBe(null);
        expect(bytes(2555904000)).toBe('2.4 GB');
        expect(container('a.b.mkv')).toBe('MKV');
        expect(codecName('MPEG4/ISO/AVC')).toBe('H.264 (AVC)');
        expect(codecName('EAC3')).toBe('Dolby Digital Plus (E-AC-3)');
    });
    it('measures the buffer ahead', () => {
        const ranges = { length: 2, start: (i) => [0, 100][i], end: (i) => [50, 130][i] };
        expect(bufferedAhead(ranges, 110)).toBe(20);
        expect(bufferedAhead(ranges, 70)).toBe(0);
    });
});

describe('warming the PC torrent', () => {
    const { warmTorrent } = require('../src/player/seekFrames');
    const hash = 'ABCDE'.repeat(8);
    afterEach(() => {
        delete global.fetch;
    });
    it('asks the PC server to open the torrent with its trackers', async () => {
        global.fetch = jest.fn(() => Promise.resolve({ ok: true }));
        await warmTorrent({ infoHash: hash, sources: ['tracker:udp://a:1', 'udp://b:2', 'dht:' + hash.toLowerCase()] }, 'http://192.168.0.2:11470/');
        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toBe(`http://192.168.0.2:11470/${hash.toLowerCase()}/create`);
        expect(JSON.parse(init.body).peerSearch.sources).toEqual(['dht:' + hash.toLowerCase(), 'tracker:udp://a:1', 'tracker:udp://b:2']);
    });
    it('does nothing without a torrent or a server, and ignores failures', async () => {
        global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
        expect(warmTorrent({ url: 'http://x/y.mp4' }, 'http://192.168.0.2:11470/')).toBeNull();
        expect(warmTorrent({ infoHash: hash }, null)).toBeNull();
        await expect(warmTorrent({ infoHash: hash }, 'http://192.168.0.2:11470')).resolves.toBeNull();
    });
});
