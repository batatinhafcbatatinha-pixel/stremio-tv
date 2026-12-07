import { parse } from '../src/router';

describe('parse', () => {
    it('reads the core deep links', () => {
        expect(parse('#/').name).toBe('home');
        expect(parse('#/detail/series/tt0903747').params).toEqual({ type: 'series', id: 'tt0903747', videoId: null });
        expect(parse('#/detail/series/tt0903747/tt0903747%3A1%3A2').params.videoId).toBe('tt0903747:1:2');
        const player = parse('#/player/abc/https%3A%2F%2Ft.io%2Fmanifest.json/https%3A%2F%2Fm.io%2Fmanifest.json/movie/tt1/tt1');
        expect(player.name).toBe('player');
        expect(player.params.stream).toBe('abc');
        expect(player.params.streamTransportUrl).toBe('https://t.io/manifest.json');
    });
});
