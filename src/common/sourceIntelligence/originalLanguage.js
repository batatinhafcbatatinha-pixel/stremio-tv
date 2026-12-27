// The language a title was made in, from Wikidata: Cinemeta does not say, and
// a release without a language in its name carries that one.
const LANGUAGES = {
    Q1860: 'en', Q7976: 'en', Q7979: 'en', Q5146: 'pt-BR', Q750553: 'pt-BR', Q922399: 'pt-PT', Q1321: 'es', Q150: 'fr', Q188: 'de', Q652: 'it',
    Q5287: 'ja', Q9176: 'ko', Q7850: 'zh', Q9192: 'zh', Q727694: 'zh', Q9186: 'zh', Q7737: 'ru', Q8798: 'uk', Q1568: 'hi', Q7411: 'nl', Q809: 'pl',
    Q256: 'tr', Q9027: 'sv', Q9035: 'da', Q9043: 'no', Q1412: 'fi', Q9056: 'cs', Q9067: 'hu', Q7913: 'ro', Q9129: 'el',
};
// When it has no language: Breaking Bad.
const COUNTRIES = {
    Q30: 'en', Q145: 'en', Q408: 'en', Q155: 'pt-BR', Q45: 'pt-PT', Q29: 'es', Q96: 'es-MX', Q414: 'es-MX', Q142: 'fr', Q183: 'de', Q38: 'it',
    Q17: 'ja', Q884: 'ko', Q148: 'zh', Q159: 'ru', Q43: 'tr',
};
const known = new Map();

const ask = (request, params) => request(`https://www.wikidata.org/w/api.php?format=json&origin=*&${Object.keys(params).map((key) => `${key}=${encodeURIComponent(params[key])}`).join('&')}`)
    .then((response) => (response.ok ? response.json() : null));

const lookUp = async (imdbId, request) => {
    const search = await ask(request, { action: 'query', list: 'search', srsearch: `haswbstatement:P345=${imdbId}` });
    const film = search && search.query && search.query.search && search.query.search[0];
    if (!film) return null;
    // The first one listed is the main one.
    const first = async (property, table) => {
        const data = await ask(request, { action: 'wbgetclaims', entity: film.title, property });
        const ids = ((data && data.claims && data.claims[property]) || [])
            .map(({ mainsnak }) => mainsnak && mainsnak.datavalue && mainsnak.datavalue.value && mainsnak.datavalue.value.id);
        return table[ids.find((id) => table[id])] || null;
    };
    return await first('P364', LANGUAGES) || first('P495', COUNTRIES);
};

// Null without an answer: the sources that say nothing then show nothing.
const originalLanguage = (imdbId, request = globalThis.fetch.bind(globalThis)) => {
    if (!/^tt\d+$/.test(imdbId || '')) return Promise.resolve(null);
    if (!known.has(imdbId)) {
        known.set(imdbId, lookUp(imdbId, request).catch(() => {
            known.delete(imdbId);
            return null;
        }));
    }
    return known.get(imdbId);
};

module.exports = { originalLanguage };
