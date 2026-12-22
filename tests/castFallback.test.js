import { loadCast } from '../src/player/xray/cast';

const ok = (body) => ({ ok: true, json: async () => body });
const answer = (routes) => jest.fn(async (url) => {
    const route = Object.keys(routes).find((part) => url.indexOf(part) !== -1);
    if (!route) return { ok: false, status: 403 };
    return ok(routes[route]);
});
const original = global.fetch;
afterEach(() => { global.fetch = original; });

test('a film\'s cast comes from Wikidata, without the companion', async () => {
    const item = (id) => ({ datavalue: { value: { id } } });
    global.fetch = answer({
        'list=search': { query: { search: [{ title: 'Q1' }] } },
        'property=P161': { claims: { P161: [{ mainsnak: item('Q2'), qualifiers: { P453: [item('Q4')] } }, { mainsnak: item('Q3') }] } },
        'property=P725': { claims: {} },
        'ids=Q2%7CQ3': { entities: { Q2: { labels: { en: { value: 'Two' } } }, Q3: { labels: { mul: { value: 'Three' } } } } },
        'ids=Q4': { entities: { Q4: { labels: { en: { value: 'The Role' } } } } },
        'prop=pageimages': { query: { pages: { 1: { title: 'Q2', thumbnail: { source: 'https://example.org/two.jpg' } }, 2: { title: 'Q3' } } } },
    });
    const cast = await loadCast('movie', 'tt1160419', '', ['Three'], false, 'http://pc');
    expect(cast).toEqual([
        { actor: 'Three', character: null, photo: null, guest: false },
        { actor: 'Two', character: 'The Role', photo: 'https://example.org/two.jpg', guest: false },
    ]);
    expect(global.fetch.mock.calls.some(([url]) => url.indexOf('http://pc') === 0)).toBe(false);
});

test('without Wikidata the companion supplies portraits, reused on pause', async () => {
    const rows = [{ actor: 'One', photo: 'https://example.org/a.jpg' }];
    global.fetch = answer({ 'http://pc/xray/cast': rows });
    const lookup = () => loadCast('movie', 'tt0307987', '', ['One'], false, 'http://pc');
    expect(await lookup()).toEqual(rows);
    const { length } = global.fetch.mock.calls;
    expect(await lookup()).toEqual(rows);
    expect(global.fetch).toHaveBeenCalledTimes(length);
});
