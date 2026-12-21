import { createStableLists } from '../src/common/stableLists';

test('keeps the mapped array of a row whose items look the same', () => {
    const map = jest.fn((item) => ({ ...item, mapped: true }));
    const stable = createStableLists(map, (mapped, item) => mapped.id === item.id);
    const [first] = stable([['a', [{ id: 1 }, { id: 2 }]]]);
    // A new state: new arrays and objects, same items.
    const [again, other] = stable([['a', [{ id: 1 }, { id: 2 }]], ['b', [{ id: 3 }]]]);
    expect(again).toBe(first);
    expect(other).toEqual([{ id: 3, mapped: true }]);
    expect(map).toHaveBeenCalledTimes(3);
    const [changed] = stable([['a', [{ id: 2 }, { id: 1 }]]]);
    expect(changed).not.toBe(first);
    // Rows that went away are forgotten.
    const [, back] = stable([['a', [{ id: 2 }, { id: 1 }]], ['b', [{ id: 3 }]]]);
    expect(back).not.toBe(other);
});
