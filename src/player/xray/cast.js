// X-Ray cast: actor, character and photo for a title, from open sources that
// need no key: TVmaze for series (with the guests of the episode) and
// Wikidata for movies. Cinemeta only has the actors' names. Port of the web
// fork's src/common/xray/cast.ts.

// v3: older entries may contain inaccessible Commons portraits.
const CACHE_PREFIX = 'xray.cast3.';
const CACHE_DAYS = 7;
const MAX_CAST = 30;

// Wikidata's query service often answers 502/503 for a moment: one more try.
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
    const main = (await getJson(`https://api.tvmaze.com/shows/${show.id}/cast`)).map((credit) => fromTvmaze(credit, false)).filter(Boolean);
    let guests = [];
    if (season !== null && episode !== null) {
        try {
            const found = await getJson(`https://api.tvmaze.com/shows/${show.id}/episodebynumber?season=${season}&number=${episode}`);
            if (found && found.id) {
                guests = (await getJson(`https://api.tvmaze.com/episodes/${found.id}/guestcast`)).map((credit) => fromTvmaze(credit, true)).filter(Boolean);
            }
        } catch (error) {
            // no guest list: the main cast is still there
        }
    }
    const seen = new Set(main.map((member) => member.actor));
    return main.concat(guests.filter((member) => !seen.has(member.actor)));
};

// Character names in the language being heard: Portuguese for the dub,
// otherwise English. Wikidata now keeps many people's names only as the
// multilingual label ('mul'): without it Hugo Weaving was a bare Q42204 and
// left out of The Matrix.
const movieCast = async (imdbId, billing, dubbed) => {
    const query = `SELECT ?actor ?actorLabel ?roleLabel ?image WHERE {
        ?film wdt:P345 "${imdbId.replace(/[^a-z0-9]/gi, '')}" .
        { ?film p:P161 ?statement . ?statement ps:P161 ?actor . }
        UNION { ?film p:P725 ?statement . ?statement ps:P725 ?actor . }
        OPTIONAL { ?statement pq:P453 ?role . }
        OPTIONAL { ?actor wdt:P18 ?image . }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "${dubbed ? 'pt-br,pt,mul,en' : 'en,mul,pt'}". }
    }`;
    const data = await getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
        headers: { accept: 'application/sparql-results+json' },
    });
    const byActor = new Map();
    ((data && data.results && data.results.bindings) || []).forEach((row) => {
        const actor = row.actorLabel && row.actorLabel.value;
        if (!actor || /^Q\d+$/.test(actor)) return;
        const role = row.roleLabel && row.roleLabel.value && !/^Q\d+$/.test(row.roleLabel.value) ? row.roleLabel.value : null;
        const image = row.image && row.image.value ? `${https(row.image.value)}?width=240` : null;
        const current = byActor.get(actor);
        byActor.set(actor, {
            actor,
            character: (current && current.character) || role,
            photo: (current && current.photo) || image,
            guest: false,
        });
    });
    // Wikidata has no billing order: Cinemeta's list (top billed) leads.
    const rank = (member) => {
        const index = billing.indexOf(member.actor);
        return index === -1 ? billing.length : index;
    };
    return Array.from(byActor.values()).sort((a, b) => rank(a) - rank(b));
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

// TV browsers may be denied by Wikidata. The companion can identify its
// requests and fill missing portraits from TVmaze and Wikipedia.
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
        const actors = await companionCast(companion, imdbId, billing, dubbed);
        if (actors.length) return actors;
        return movieCast(imdbId, billing, dubbed);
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
