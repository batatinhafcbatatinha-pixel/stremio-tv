import { readItems, computeStats, formatHours } from '../src/common/watchStats';

const item = (id, type, hours, lastWatched, extra = {}) => ({
    _id: id, name: id, type, _mtime: '2026-01-01T00:00:00Z',
    state: { overallTimeWatched: hours * 3600000, lastWatched, timesWatched: 0, flaggedWatched: 0, ...extra },
});

describe('watch statistics', () => {
    it('reads both library buckets, newest copy wins', () => {
        const storage = {
            getItem: (key) => JSON.stringify({ items: key === 'library'
                ? { a: { ...item('a', 'movie', 1, null), _mtime: '2026-01-01T00:00:00Z' } }
                : { a: { ...item('a', 'movie', 2, null), _mtime: '2026-02-01T00:00:00Z' }, b: item('b', 'series', 3, null) } }),
        };
        const items = readItems(storage);
        expect(items.length).toBe(2);
        expect(items.find((value) => value._id === 'a').state.overallTimeWatched).toBe(7200000);
    });

    it('sums time, titles, types, months and the top list', () => {
        const now = new Date(2026, 11, 7);
        const stats = computeStats([
            item('m1', 'movie', 2, new Date(2026, 11, 1).toISOString(), { timesWatched: 1 }),
            item('s1', 'series', 10, new Date(2026, 5, 3).toISOString()),
            item('s2', 'series', 0, new Date(2025, 0, 3).toISOString()),
        ], now);
        expect(stats.titles).toBe(2);
        expect(stats.completed).toBe(1);
        expect(stats.hours).toBe(12);
        expect(stats.thisYear).toBe(2);
        expect(stats.byType.series).toEqual({ titles: 1, hours: 10 });
        expect(stats.months[11].hours).toBe(2);
        expect(stats.months[5].hours).toBe(10);
        expect(stats.top.map((value) => value.id)).toEqual(['s1', 'm1']);
        expect(formatHours(0.5)).toBe('30 min');
        expect(formatHours(12.4)).toBe('12 h');
    });
});
