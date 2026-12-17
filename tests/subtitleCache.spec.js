import { cachedSubtitle, saveSubtitle, subtitleCacheKey } from '../src/common/subtitleCache';

const track = (n) => ({ id: `AUTOSYNC_${n}`, lang: 'pob', label: 'pob · sync', content: `WEBVTT ${n}`, url: 'ignored' });

describe('subtitle cache', () => {
    beforeEach(() => window.localStorage.clear());

    it('keys by title and file', () => {
        expect(subtitleCacheKey('tt1', { infoHash: 'ABC', fileIdx: 2 })).toBe('tt1|abc:2');
        expect(subtitleCacheKey('tt1', { url: 'https://x/y.mkv' })).toBe('tt1|https://x/y.mkv');
        expect(subtitleCacheKey(null, { url: 'x' })).toBe(null);
    });

    it('keeps the last three files, the one read last moving to the front', () => {
        saveSubtitle('a', track(1), 1000);
        saveSubtitle('b', track(2), 2000);
        saveSubtitle('c', track(3), 3000);
        expect(cachedSubtitle('a', 4000).content).toBe('WEBVTT 1');
        saveSubtitle('d', track(4), 5000);
        expect(cachedSubtitle('b', 6000)).toBe(null);
        expect(cachedSubtitle('a', 6000).content).toBe('WEBVTT 1');
        expect(cachedSubtitle('d', 6000).url).toBeUndefined();
    });

    it('forgets a file unused for three weeks', () => {
        saveSubtitle('a', track(1), 0);
        expect(cachedSubtitle('a', 22 * 24 * 60 * 60 * 1000)).toBe(null);
    });
});
