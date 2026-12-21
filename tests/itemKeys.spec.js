import { itemKeys } from '../src/common/itemKeys';

test('keys follow the title, not its place, and stay unique', () => {
    expect(itemKeys([{ id: 'a' }, { id: 'b' }])).toEqual(['a', 'b']);
    expect(itemKeys([{ id: 'b' }, { id: 'a' }])).toEqual(['b', 'a']);
    expect(itemKeys([{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: 'a' }])).toEqual(['a', 'b', 'a~1', 'a~2']);
});
