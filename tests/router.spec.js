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

    it('reads the side bar screens and their queries', () => {
        expect(parse('#/search?search=the%20bear').query.search).toBe('the bear');
        const discover = parse('#/discover/https%3A%2F%2Fv3-cinemeta.strem.io%2Fmanifest.json/movie/top?genre=Drama');
        expect(discover.name).toBe('discover');
        expect(discover.params).toEqual({ transportUrl: 'https://v3-cinemeta.strem.io/manifest.json', type: 'movie', catalogId: 'top' });
        expect(discover.query).toEqual({ genre: 'Drama' });
        expect(parse('#/discover').params.type).toBe(null);
        expect(parse('#/library/series?sort=name').params.type).toBe('series');
        expect(parse('#/settings').name).toBe('settings');
        expect(parse('#/intro').name).toBe('intro');
    });
});
