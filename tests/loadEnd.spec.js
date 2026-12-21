import { loadEnd } from '../src/common/loadEnd';

const ready = { content: { type: 'Ready', content: [{ id: 1 }] } };
const empty = { content: { type: 'Ready', content: [] } };
const failed = { content: { type: 'Err', content: 'HTTP 504' } };
const loading = { content: { type: 'Loading' } };
const unasked = { content: null };

test('counts a fixed distance while catalogs answer', () => {
    expect(loadEnd([ready, ready, ready, loading, loading, unasked, unasked], 1, 4)).toBe(5);
    expect(loadEnd([ready, ready], 0, 4)).toBe(1);
    expect(loadEnd([], 0, 4)).toBe(0);
});

test('goes past catalogs that failed or are empty', () => {
    // Round 5 on the Samsung: 5-8 answered 504, 9+ were never asked.
    const board = [ready, ready, ready, ready, ready, failed, failed, failed, failed, unasked, unasked, unasked, unasked, unasked];
    expect(loadEnd(board, 4, 4)).toBe(12);
    // A search whose first catalogs have nothing.
    expect(loadEnd([empty, empty, empty, empty, empty, unasked, unasked], 0, 1)).toBe(5);
});
