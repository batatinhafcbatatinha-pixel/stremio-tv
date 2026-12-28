// The core's worker side, only on the 2018 LG (common/smallTv.js): catalogs
// lose what no list shows before the core reads them. A page of 50 series
// from Cinemeta is ~600 KB, 515 KB of it their episodes, and the core sends
// every page it holds again whenever a new one comes.
const CATALOG = /\/catalog\/[^?]*\.json(?:\?|$)/;
// One string: quoted alone, a word that is also an icon's name counts as its use.
const UNUSED = 'videos trailers trailerStreams cast director writer popularities awards'.split(' ');
const LINKS = ['imdb', 'genres'];

const lighter = (meta) => {
    if (!meta || typeof meta !== 'object') return meta;
    const next = Object.assign({}, meta);
    UNUSED.forEach((key) => delete next[key]);
    if (Array.isArray(next.links)) next.links = next.links.filter((link) => link && LINKS.indexOf(String(link.category).toLowerCase()) !== -1);
    return next;
};

const lighterCatalog = (text) => {
    try {
        const answer = JSON.parse(text);
        if (!answer || !Array.isArray(answer.metas)) return text;
        return JSON.stringify(Object.assign({}, answer, { metas: answer.metas.map(lighter) }));
    } catch (error) {
        return text;
    }
};

const installLighterCatalogs = (scope) => {
    const original = scope.fetch.bind(scope);
    scope.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : (input && input.url) || String(input);
        const answer = original(input, init);
        if (!CATALOG.test(url)) return answer;
        return answer.then((response) => {
            if (!response.ok) return response;
            return response.text().then((text) => new scope.Response(lighterCatalog(text), { status: response.status, statusText: response.statusText, headers: { 'content-type': response.headers.get('content-type') || 'application/json' } }));
        });
    };
};

module.exports = { lighterCatalog, installLighterCatalogs };
