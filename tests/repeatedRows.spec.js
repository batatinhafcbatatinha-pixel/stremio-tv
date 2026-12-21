import { createRepeatCheck } from '../src/common/repeatedRows';

const catalog = (addon, id, type = 'series') => ({ addon: { manifest: { id: addon } }, id, type });
const items = [{ id: 'tt1' }, { id: 'tt2' }];

test('only the same catalog of the same addon with the same items repeats', () => {
    const repeated = createRepeatCheck();
    expect(repeated(catalog('serializd', 'watching'), items)).toBe(false);
    expect(repeated(catalog('serializd', 'watchlist'), items)).toBe(false);
    expect(repeated(catalog('cinemeta', 'watching'), items)).toBe(false);
    // Another account of the same addon: other items.
    expect(repeated(catalog('serializd', 'watching'), [{ id: 'tt3' }])).toBe(false);
    expect(repeated(catalog('serializd', 'watching'), [{ id: 'tt1' }, { id: 'tt2' }])).toBe(true);
    // No addon id: nothing to compare.
    expect(repeated({ id: 'x', type: 'movie' }, items)).toBe(false);
    expect(repeated({ id: 'x', type: 'movie' }, items)).toBe(false);
});
