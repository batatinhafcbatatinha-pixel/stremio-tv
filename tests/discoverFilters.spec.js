const { parseYear, parseRuntime, parseRating, applyFilters, isActive, DEFAULTS } = require('../src/common/discoverFilters');

describe('discover local filters', () => {
    it('parses year and runtime', () => {
        expect(parseYear('2008–2013')).toBe(2008);
        expect(parseYear(null)).toBe(null);
        expect(parseRuntime('2h 28min')).toBe(148);
        expect(parseRuntime('148 min')).toBe(148);
        expect(parseRuntime('45m')).toBe(45);
        expect(parseRuntime('N/A')).toBe(null);
    });

    it('filters and keeps catalog indexes', () => {
        const items = [
            { releaseInfo: '2010', runtime: '148 min', watched: true, inLibrary: true },
            { releaseInfo: '2021', runtime: '1h 50min', watched: false, inLibrary: false },
            { releaseInfo: '1994', runtime: '142 min', watched: false, inLibrary: true },
            { releaseInfo: null, runtime: null, watched: false, inLibrary: false },
        ];
        expect(applyFilters(items, DEFAULTS).length).toBe(4);
        expect(applyFilters(items, { ...DEFAULTS, year: '2010' }).map(({ index }) => index)).toEqual([0, 1]);
        expect(applyFilters(items, { ...DEFAULTS, year: 'older' }).map(({ index }) => index)).toEqual([2]);
        expect(applyFilters(items, { ...DEFAULTS, runtime: '120' }).map(({ index }) => index)).toEqual([1]);
        expect(applyFilters(items, { ...DEFAULTS, state: 'unwatched' }).map(({ index }) => index)).toEqual([1, 2, 3]);
        expect(applyFilters(items, { ...DEFAULTS, state: 'inLibrary' }).map(({ index }) => index)).toEqual([0, 2]);
        expect(isActive(DEFAULTS)).toBe(false);
        expect(isActive({ ...DEFAULTS, state: 'unwatched' })).toBe(true);
    });

    it('filters by IMDb rating from the imdb link', () => {
        expect(parseRating([{ name: '8.8', category: 'imdb', url: 'x' }])).toBe(8.8);
        expect(parseRating([{ name: 'Drama', category: 'Genres' }])).toBe(null);
        const items = [{ links: [{ name: '8.1', category: 'imdb' }] }, { links: [{ name: '6.4', category: 'imdb' }] }, { links: [] }];
        expect(applyFilters(items, { ...DEFAULTS, rating: '7' }).map(({ index }) => index)).toEqual([0]);
    });
});
