import { readWarmImages } from '../src/common/decoded';

const storage = (value) => ({ getItem: () => value });

test('reads the remembered first posters, dropping anything odd', () => {
    const good = { url: 'https://images.metahub.space/poster/small/tt1/img', width: 175, height: 260, anchorTop: false };
    const entries = [good, { url: 'javascript:alert(1)', width: 1, height: 1 }, { url: 'https://x/y', width: 0, height: 10 }, null];
    expect(readWarmImages(storage(JSON.stringify(entries)))).toEqual([good]);
    expect(readWarmImages(storage(JSON.stringify(Array(12).fill(good))))).toHaveLength(8);
    expect(readWarmImages(storage('not json'))).toEqual([]);
    expect(readWarmImages(storage(null))).toEqual([]);
});
