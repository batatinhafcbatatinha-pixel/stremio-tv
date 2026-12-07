import { linkHref, firstPlayable, setLineup, neighbourHref, tuneHref } from '../src/common/channels';

describe('live channels', () => {
    it('switches inside the row the channel came from, wrapping', () => {
        setLineup([{ type: 'tv', id: 'a' }, { type: 'tv', id: 'b' }, { type: 'tv', id: 'c' }]);
        expect(neighbourHref('a', 1)).toBe('#/detail/tv/b/b?autoplay=1');
        expect(neighbourHref('a', -1)).toBe('#/detail/tv/c/c?autoplay=1');
        expect(tuneHref('tv', 'x:y')).toBe('#/detail/tv/x%3Ay/x%3Ay?autoplay=1');
    });

    it('falls back to the addon links', () => {
        setLineup([]);
        const links = [{ category: 'Canais', name: '▶ Globo', url: 'stremio:///detail/tv/globo/globo' }];
        expect(neighbourHref('z', 1, links)).toBe('#/detail/tv/globo/globo?autoplay=1');
        expect(linkHref(links, 'previous')).toBe(null);
    });

    it('picks the first source the player opens', () => {
        const groups = [
            { content: { type: 'Loading' } },
            { content: { type: 'Ready', content: [{ externalUrl: 'x', deepLinks: {} }, { url: 'http://a/live.m3u8', deepLinks: { player: '#/player/1' } }] } },
        ];
        expect(firstPlayable(groups).url).toBe('http://a/live.m3u8');
        expect(firstPlayable([])).toBe(null);
    });
});
