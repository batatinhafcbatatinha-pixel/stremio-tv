const { seedsFrom, buildProfile, scoreCandidates, toItem } = require('../src/common/tasteProfile');

const item = (id, type, hours, finished = false) => ({
    _id: id, type, name: id, removed: false,
    state: { overallTimeWatched: hours * 3600000, timesWatched: finished ? 1 : 0, flaggedWatched: 0 },
});

describe('taste profile', () => {
    const items = [item('tt1', 'series', 40), item('tt2', 'movie', 2, true), item('tt3', 'movie', 0.01), item('livetv:x', 'tv', 5)];
    const metas = {
        tt1: { genres: ['Crime', 'Drama'], director: [], cast: ['Bryan Cranston', 'Aaron Paul'] },
        tt2: { genres: ['Sci-Fi', 'Drama'], director: ['Christopher Nolan'], cast: ['Matthew McConaughey'] },
    };

    it('seeds only watched IMDb titles, heaviest first', () => {
        const seeds = seedsFrom(items);
        expect(seeds.map((s) => s.id)).toEqual(['tt1', 'tt2']);
    });

    it('weights genres and people', () => {
        const profile = buildProfile(seedsFrom(items), metas);
        expect(profile.genres[0].name).toBe('Drama');
        expect(profile.genres.map((g) => g.name)).toContain('Crime');
        expect(profile.people.map((p) => p.name)).toContain('Christopher Nolan');
        expect(Object.keys(profile.types).sort()).toEqual(['movie', 'series']);
    });

    it('ranks candidates and skips what was seen', () => {
        const profile = buildProfile(seedsFrom(items), metas);
        const candidates = [
            { id: 'tt1', genres: ['Crime', 'Drama'], imdbRating: '9.5' },
            { id: 'tt10', genres: ['Comedy'], imdbRating: '9.0' },
            { id: 'tt11', genres: ['Crime', 'Drama'], imdbRating: '7.5' },
            { id: 'tt12', genres: ['Sci-Fi'], director: ['Christopher Nolan'], imdbRating: '8.0' },
            { id: 'tt11', genres: ['Crime', 'Drama'], imdbRating: '7.5' },
        ];
        const ranked = scoreCandidates(candidates, profile, new Set(['tt1']));
        expect(ranked.map((r) => r.meta.id)).toEqual(['tt11', 'tt12', 'tt10']);
        expect(ranked[1].because).toBe('Christopher Nolan');
    });

    it('builds board items', () => {
        expect(toItem({ id: 'tt2', type: 'movie', name: 'X', poster: 'p' }).deepLinks.metaDetailsStreams).toBe('#/detail/movie/tt2/tt2');
    });
});

describe('seen titles', () => {
    it('counts any watch time or a watched mark', () => {
        const { seenIds } = require('../src/common/tasteProfile');
        const ids = seenIds([
            { _id: 'tt1', state: { overallTimeWatched: 60000 } },
            { _id: 'tt2', state: { overallTimeWatched: 0, timesWatched: 1 } },
            { _id: 'tt3', state: { overallTimeWatched: 0, flaggedWatched: 1 } },
            { _id: 'tt4', state: { overallTimeWatched: 0 } },
        ]);
        expect(Array.from(ids)).toEqual(['tt1', 'tt2', 'tt3']);
    });
});
