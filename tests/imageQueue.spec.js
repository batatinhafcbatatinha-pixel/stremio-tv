import { createBitmapCache, createDrawQueue, createRequestQueue } from '../src/common/imageQueue';

test('sends a few requests at a time, priority first, then in order', () => {
    const sent = [];
    const queue = createRequestQueue({ limit: 2, send: (message) => sent.push(message) });
    ['a', 'b', 'c', 'd'].forEach((id) => queue.add(id, id));
    queue.add('hero', 'hero', 1);
    expect(sent).toEqual(['a', 'b']);
    queue.cancel('c');
    queue.done('a');
    expect(sent).toEqual(['a', 'b', 'hero']);
    // An answer after a timeout does not free a second turn.
    queue.done('b');
    queue.done('b');
    expect(sent).toEqual(['a', 'b', 'hero', 'd']);
    queue.add('e', 'e');
    expect(sent).toHaveLength(4);
    queue.done('hero');
    expect(sent).toEqual(['a', 'b', 'hero', 'd', 'e']);
});

test('draws a few per frame and skips cancelled ones', () => {
    const frames = [];
    const queue = createDrawQueue({ perFrame: 2, schedule: (run) => frames.push(run) });
    const done = [];
    const cancels = [1, 2, 3, 4, 5].map((n) => queue.add(() => {
        if (n === 1) throw new Error('lost canvas');
        done.push(n);
    }));
    cancels[3]();
    expect(frames).toHaveLength(1);
    frames.shift()();
    expect(done).toEqual([2]);
    frames.shift()();
    expect(done).toEqual([2, 3, 5]);
    expect(frames).toHaveLength(0);
});

test('keeps recent bitmaps within a byte budget and never closes one in use', () => {
    const bitmap = (name) => ({ name, close: jest.fn() });
    const cache = createBitmapCache({ maxBytes: 100 });
    const a = bitmap('a');
    const b = bitmap('b');
    const c = bitmap('c');
    expect(cache.put('a', a, 25)).toBe(true);
    cache.release('a');
    expect(cache.put('b', b, 25)).toBe(true);
    cache.release('b');
    expect(cache.take('a')).toBe(a); // a is now the most recent
    expect(cache.put('big', bitmap('big'), 26)).toBe(false);
    expect(cache.put('c', c, 25)).toBe(true);
    cache.release('c');
    expect(cache.put('d', bitmap('d'), 25)).toBe(true);
    expect(cache.size).toBe(100);
    expect(cache.put('e', bitmap('e'), 25)).toBe(true);
    // Over budget: b (least recent, unused) goes; a is still drawn and stays.
    expect(b.close).toHaveBeenCalled();
    expect(a.close).not.toHaveBeenCalled();
    expect(cache.take('b')).toBeNull();
    cache.release('a');
    expect(cache.size).toBe(100);
    cache.release('d');
    cache.release('e');
    expect(cache.put('f', bitmap('f'), 25)).toBe(true);
    expect(a.close).toHaveBeenCalled();
    expect(cache.take('a')).toBeNull();
});
