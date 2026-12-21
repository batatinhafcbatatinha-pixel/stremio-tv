import { background } from '../src/common/images';

test('hero backdrops ask TMDB for 1280 px at most', () => {
    expect(background('https://image.tmdb.org/t/p/original/a.jpg')).toBe('https://image.tmdb.org/t/p/w1280/a.jpg');
    expect(background('https://image.tmdb.org/t/p/w1920/a.jpg')).toBe('https://image.tmdb.org/t/p/w1280/a.jpg');
    expect(background('https://image.tmdb.org/t/p/w780/a.jpg')).toBe('https://image.tmdb.org/t/p/w780/a.jpg');
    expect(background('https://images.metahub.space/background/medium/tt1/img')).toBe('https://images.metahub.space/background/medium/tt1/img');
    expect(background(null)).toBeNull();
});
