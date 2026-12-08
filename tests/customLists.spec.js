const { toggleInList, isInList, toBoardItem } = require('../src/common/customLists');

const empty = { favorites: [], rewatch: [], abandoned: [] };
const meta = { id: 'tt1', type: 'series', name: 'X', poster: 'p' };

describe('custom lists', () => {
    it('adds and removes', () => {
        const added = toggleInList(empty, 'favorites', meta);
        expect(isInList(added, 'favorites', 'tt1')).toBe(true);
        expect(isInList(toggleInList(added, 'favorites', meta), 'favorites', 'tt1')).toBe(false);
        expect(empty.favorites.length).toBe(0);
    });

    it('abandoned and watch again exclude each other', () => {
        const rewatch = toggleInList(empty, 'rewatch', meta);
        const abandoned = toggleInList(rewatch, 'abandoned', meta);
        expect(isInList(abandoned, 'abandoned', 'tt1')).toBe(true);
        expect(isInList(abandoned, 'rewatch', 'tt1')).toBe(false);
    });

    it('ignores unknown lists', () => {
        expect(toggleInList(empty, 'nope', meta)).toBe(empty);
    });

    it('board items link to details', () => {
        expect(toBoardItem({ ...meta, addedAt: 1 }).deepLinks.metaDetailsVideos).toBe('#/detail/series/tt1');
    });
});
