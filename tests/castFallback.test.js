import { loadCast } from '../src/player/xray/cast';

test('a companion lookup supplies portraits and is reused on pause', async () => {
    const original = global.fetch;
    const rows = [{ actor: 'One', photo: 'https://example.org/a.jpg' }];
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => rows }));
    try {
        const lookup = () => loadCast('movie', 'tt0307987', '', ['One'], false, 'http://pc');
        expect(await lookup()).toEqual(rows);
        expect(await lookup()).toEqual(rows);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch.mock.calls[0][0]).toBe('http://pc/xray/cast');
    } finally { global.fetch = original; }
});
