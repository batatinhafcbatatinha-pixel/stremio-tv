import { gridWindow, measureGrid, slotOf } from '../src/common/gridWindow';
import { createStableItems } from '../src/common/stableLists';
import { lighterCatalog } from '../src/lighterCatalogs';

const tops = (count, columns, height) => Array.from({ length: count }, (_, index) => 10 + Math.floor(index / columns) * height);

describe('the posters of a grid that exist', () => {
    it('measures the rows', () => {
        expect(measureGrid(tops(28, 9, 288))).toEqual({ columns: 9, rowHeight: 288 });
        expect(measureGrid(tops(5, 9, 288))).toEqual({ columns: 5, rowHeight: 0 });
        expect(measureGrid([10])).toBe(null);
    });
    it('keeps the rows around the focus, in the same place', () => {
        const size = { columns: 9, rowHeight: 288, count: 900 };
        expect(gridWindow({ ...size, focus: 4 })).toEqual({ first: 0, end: 36, above: 0 });
        expect(gridWindow({ ...size, focus: 90 })).toEqual({ first: 63, end: 126, above: 7 * 288 });
        expect(gridWindow({ ...size, focus: 899 })).toEqual({ first: 96 * 9, end: 900, above: 96 * 288 });
        expect(gridWindow({ ...size, rowHeight: 0, focus: 500 })).toEqual({ first: 0, end: 900, above: 0 });
    });
    it('gives each poster kept a place of its own, and the same one while it stays', () => {
        for (let focus = 0; focus < 300; focus += 9) {
            const { first, end } = gridWindow({ focus, count: 300, columns: 9, rowHeight: 288 });
            const slots = Array.from({ length: end - first }, (_, offset) => slotOf(first + offset, 9));
            expect(new Set(slots).size).toBe(slots.length);
        }
    });
});

it('keeps the titles that did not change when a page is added', () => {
    const stable = createStableItems((item) => ({ ...item }), (shown, item) => shown.id === item.id && shown.watched === item.watched);
    const before = stable([{ id: 'a' }, { id: 'b' }]);
    const after = stable([{ id: 'a' }, { id: 'b', watched: true }, { id: 'c' }]);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toEqual({ id: 'b', watched: true });
    expect(after).toHaveLength(3);
});

it('takes from a catalog what no list shows', () => {
    const links = [{ name: '8.1', category: 'imdb' }, { name: 'Drama', category: 'Genres' }, { name: 'Someone', category: 'Cast' }];
    const answer = JSON.parse(lighterCatalog(JSON.stringify({ metas: [{ id: 'tt1', name: 'A', videos: [{ id: 1 }], links, behaviorHints: { defaultVideoId: 'tt1' } }], hasMore: true })));
    expect(answer).toEqual({ metas: [{ id: 'tt1', name: 'A', links: links.slice(0, 2), behaviorHints: { defaultVideoId: 'tt1' } }], hasMore: true });
    expect(lighterCatalog('{"metasDetailed":[{"videos":[1]}]}')).toBe('{"metasDetailed":[{"videos":[1]}]}');
    expect(lighterCatalog('not json')).toBe('not json');
});
