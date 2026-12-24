// X-Ray cast: actor, character and photo for a title, from open sources that
// need no key: TVmaze for series (with the guests of the episode) and
// Wikidata for movies. Cinemeta only has the actors' names. Port of the web
// fork's src/common/xray/cast.ts.

// v3: older entries may contain inaccessible Commons portraits.
const CACHE_PREFIX = 'xray.cast3.';
const CACHE_DAYS = 7;
const MAX_CAST = 30;

// Wikidata sometimes answers 502/503 for a moment: one more try.
// Each request gives up after 10 s so a slow source does not hold the rest.
const getJson = (url, init, retries = 1) => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => controller && controller.abort(), 10000);
    return fetch(url, { ...init, signal: controller ? controller.signal : undefined })
        .then((response) => {
            if (response.status >= 500 && retries > 0) {
                return new Promise((resolve) => setTimeout(resolve, 1500)).then(() => getJson(url, init, retries - 1));
            }
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        })
        .finally(() => clearTimeout(timer));
};

const https = (url) => (typeof url === 'string' && url.length > 0 ? url.replace(/^http:/, 'https:') : null);

const fromTvmaze = (credit, guest) => {
    const person = credit && credit.person;
    const actor = person && person.name;
    if (!actor) return null;
    const character = credit.character || null;
    return {
        actor,
        character: character && character.name ? character.name : null,
        // The actor's own photo: it is who is on screen (and what faces match).
        photo: https(person.image && person.image.medium) || https(character && character.image && character.image.medium),
        guest,
    };
};

const seriesCast = async (imdbId, season, episode) => {
    const show = await getJson(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`);
    if (!show || !show.id) return [];
    const guestsOf = async () => {
        if (season === null || episode === null) return [];
        try {
            const found = await getJson(`https://api.tvmaze.com/shows/${show.id}/episodebynumber?season=${season}&number=${episode}`);
            if (!found || !found.id) return [];
            return (await getJson(`https://api.tvmaze.com/episodes/${found.id}/guestcast`)).map((credit) => fromTvmaze(credit, true)).filter(Boolean);
        } catch (error) {
            return []; // the main cast is still there
        }
    };
    const [credits, guests] = await Promise.all([getJson(`https://api.tvmaze.com/shows/${show.id}/cast`), guestsOf()]);
    const main = credits.map((credit) => fromTvmaze(credit, false)).filter(Boolean);
    const seen = new Set(main.map((member) => member.actor));
    return main.concat(guests.filter((member) => !seen.has(member.actor)));
};

// Wikidata's regular API: its query service refuses TVs (403).
const wikidata = (params) => getJson(`https://www.wikidata.org/w/api.php?format=json&origin=*&${Object.keys(params).map((key) => `${key}=${encodeURIComponent(params[key])}`).join('&')}`);
const BATCH = 50;
const itemOf = (snak) => (snak && snak.datavalue && snak.datavalue.value && snak.datavalue.value.id) || null;

// Character names in the language being heard: Portuguese for the dub,
// otherwise English. Wikidata now keeps many people's names only as the
// multilingual label ('mul').
const movieCast = async (imdbId, billing, dubbed) => {
    const found = await wikidata({ action: 'query', list: 'search', srsearch: `haswbstatement:P345=${imdbId.replace(/[^a-z0-9]/gi, '')}` });
    const film = found && found.query && found.query.search && found.query.search[0];
    if (!film) return [];
    const claimsOf = (property) => wikidata({ action: 'wbgetclaims', entity: film.title, property }).then((data) => (data.claims && data.claims[property]) || []);
    const [cast, voices] = await Promise.all([claimsOf('P161'), claimsOf('P725')]);
    const roles = new Map();
    cast.concat(voices).forEach((claim) => {
        const actor = itemOf(claim.mainsnak);
        const role = itemOf(((claim.qualifiers && claim.qualifiers.P453) || [])[0]);
        if (actor) roles.set(actor, roles.get(actor) || role);
    });
    // As many people as one request answers, and their characters in another.
    const people = Array.from(roles.keys()).slice(0, BATCH);
    const characters = people.map((id) => roles.get(id)).filter((id, index, all) => id && all.indexOf(id) === index);
    if (people.length === 0) return [];
    const languages = dubbed ? ['pt-br', 'pt', 'mul', 'en'] : ['en', 'mul', 'pt'];
    const labelsOf = (ids) => (ids.length === 0 ? Promise.resolve({}) :
        wikidata({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels', languages: languages.join('|') }).then((data) => data.entities || {}));
    const [names, parts, images] = await Promise.all([
        labelsOf(people),
        labelsOf(characters).catch(() => ({})),
        wikidata({ action: 'query', titles: people.join('|'), prop: 'pageimages', piprop: 'thumbnail', pithumbsize: 240, pilimit: BATCH })
            .then((data) => Object.values((data.query && data.query.pages) || {})).catch(() => []),
    ]);
    const labelIn = (entities, id) => {
        const labels = (id && entities[id] && entities[id].labels) || {};
        const language = languages.find((code) => labels[code]);
        return language ? labels[language].value : null;
    };
    const photos = new Map(images.map((page) => [page.title, page.thumbnail ? https(page.thumbnail.source) : null]));
    // Wikidata has no billing order: Cinemeta's list (top billed) leads.
    const rank = (member) => {
        const index = billing.indexOf(member.actor);
        return index === -1 ? billing.length : index;
    };
    return people
        .map((id) => ({ actor: labelIn(names, id), character: labelIn(parts, roles.get(id)), photo: photos.get(id) || null, guest: false }))
        .filter((member) => member.actor)
        .sort((a, b) => rank(a) - rank(b));
};

const memory = new Map();

const readCache = (key) => {
    if (memory.has(key)) return memory.get(key);
    try {
        const cached = JSON.parse(window.localStorage.getItem(CACHE_PREFIX + key) || 'null');
        if (cached && Array.isArray(cached.cast) && Date.now() - cached.at < CACHE_DAYS * 86400000) return cached.cast;
    } catch (error) {
        // ignore
    }
    return null;
};

const writeCache = (key, cast) => {
    memory.set(key, cast);
    try {
        window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), cast }));
    } catch (error) {
        // full storage: fetched again next time
    }
};

const inFlight = new Map();

// The companion fills missing portraits from TVmaze and Wikipedia.
async function companionCast(base, imdbId, billing, dubbed) {
    if (!base) return [];
    try {
        const rows = await getJson(base + '/xray/cast', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ imdbId, billing: billing.slice(0, 12), dubbed }),
        }, 0);
        return Array.isArray(rows) ? rows.filter((row) => row && row.actor && row.photo) : [];
    } catch (_) {
        return [];
    }
}

// `videoId` is the episode id ("tt0903747:1:3") or the movie's own id.
export const loadCast = (type, imdbId, videoId, billing, dubbed = false, companion = null) => {
    if (!/^tt\d+$/.test(imdbId || '')) return Promise.resolve([]);
    const parts = (videoId || '').split(':');
    const season = type === 'series' && parts.length === 3 ? Number(parts[1]) : null;
    const episode = type === 'series' && parts.length === 3 ? Number(parts[2]) : null;
    const key = type === 'series' ? `${imdbId}:${season === null ? '' : season}:${episode === null ? '' : episode}` : `${imdbId}:${dubbed ? 'pt' : 'en'}`;
    const cached = readCache(key);
    if (cached) return Promise.resolve(cached);
    if (inFlight.has(key)) return inFlight.get(key);
    const resolve = async () => {
        if (type === 'series') {
            const series = await seriesCast(imdbId, season, episode).catch(() => []);
            if (series.some((member) => member.photo)) return series;
        }
        // The PC only when Wikidata has nobody to show: turned off, it costs 10 s.
        const actors = await movieCast(imdbId, billing, dubbed).catch(() => []);
        if (actors.some((member) => member.photo)) return actors;
        const others = await companionCast(companion, imdbId, billing, dubbed);
        return others.length > 0 ? others : actors;
    };
    const request = resolve()
        .then((cast) => {
            const trimmed = cast.slice(0, MAX_CAST);
            if (trimmed.length > 0) writeCache(key, trimmed);
            return trimmed;
        })
        .finally(() => inFlight.delete(key));
    inFlight.set(key, request);
    return request;
};
