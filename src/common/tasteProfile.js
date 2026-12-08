// Taste profile and recommendations from what was watched on this device.
// Genres, cast and directors come from Cinemeta (the meta of each watched
// title, cached); candidates are Cinemeta's top / best rated per genre.
// Nothing leaves the device except the Cinemeta requests the app already makes.

const { readItems } = require('./watchStats');
const { abandonedIds } = require('./customLists');

const CINEMETA = 'https://v3-cinemeta.strem.io';
const META_CACHE_KEY = 'taste.meta';
const META_CACHE_MAX = 1000;
const META_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SEEDS = 40;
const TOP_GENRES = 3;
const HOUR_MS = 60 * 60 * 1000;
// Opened for a few minutes says nothing about taste.
const MIN_SEED_MS = 15 * 60 * 1000;

const isImdb = (id) => typeof id === 'string' && /^tt\d+$/.test(id);

// Titles already seen (any time watched, or marked watched).
const seenIds = (items = readItems()) => new Set(items
    .filter((item) => (item.state?.overallTimeWatched ?? 0) > 0 || item.state?.timesWatched > 0 || item.state?.flaggedWatched > 0)
    .map((item) => item._id));

// How much a watched title says about taste.
const seedWeight = (item) => {
    const hours = (item?.state?.overallTimeWatched ?? 0) / HOUR_MS;
    const finished = item?.state?.timesWatched > 0 || item?.state?.flaggedWatched > 0;
    return Math.log1p(Math.max(0, hours)) + (finished ? 1 : 0) + (item?.removed ? 0 : 0.5);
};

const seedsFrom = (items) => items
    .filter((item) => isImdb(item._id) && ['movie', 'series'].includes(item.type) &&
        ((item.state?.overallTimeWatched ?? 0) >= MIN_SEED_MS || item.state?.timesWatched > 0 || item.state?.flaggedWatched > 0))
    .map((item) => ({ id: item._id, type: item.type, name: item.name, weight: seedWeight(item), lastWatched: item.state?.lastWatched }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_SEEDS);

const addWeights = (target, keys, weight) => {
    (Array.isArray(keys) ? keys : []).forEach((key) => {
        if (typeof key === 'string' && key.length > 0) target[key] = (target[key] ?? 0) + weight;
    });
};

const ranked = (weights) => Object.entries(weights).sort((a, b) => b[1] - a[1]).map(([name, weight]) => ({ name, weight }));

// seeds + their metas → weights per genre / person and per type.
const buildProfile = (seeds, metas) => {
    const genres = {};
    const people = {};
    const types = {};
    seeds.forEach((seed) => {
        const meta = metas[seed.id];
        types[seed.type] = (types[seed.type] ?? 0) + seed.weight;
        if (!meta) return;
        addWeights(genres, meta.genres, seed.weight);
        addWeights(people, meta.director, seed.weight);
        addWeights(people, (meta.cast ?? []).slice(0, 4), seed.weight * 0.5);
    });
    return { genres: ranked(genres), people: ranked(people), types };
};

const rating = (meta) => {
    const value = parseFloat(meta?.imdbRating);
    return Number.isFinite(value) ? value : null;
};

// Score candidates: genre affinity, shared people, IMDb rating.
const scoreCandidates = (candidates, profile, excluded) => {
    const genreWeights = Object.fromEntries(profile.genres.map(({ name, weight }) => [name, weight]));
    const peopleWeights = Object.fromEntries(profile.people.map(({ name, weight }) => [name, weight]));
    const maxGenre = profile.genres[0]?.weight || 1;
    const maxPerson = profile.people[0]?.weight || 1;
    const seen = new Set();
    return candidates
        .filter((meta) => meta && isImdb(meta.id) && !excluded.has(meta.id) && !seen.has(meta.id) && seen.add(meta.id))
        .map((meta) => {
            const genres = Array.isArray(meta.genres) ? meta.genres : [];
            const genreScore = genres.reduce((sum, genre) => sum + (genreWeights[genre] ?? 0) / maxGenre, 0) / Math.max(1, Math.sqrt(genres.length));
            const people = [...(meta.director ?? []), ...(meta.cast ?? []).slice(0, 4)];
            const peopleScore = people.reduce((sum, person) => sum + (peopleWeights[person] ?? 0) / maxPerson, 0);
            const because = people.find((person) => peopleWeights[person]) ?? genres.find((genre) => genreWeights[genre]) ?? null;
            return { meta, score: genreScore + 0.6 * peopleScore + 0.15 * (rating(meta) ?? 6), because };
        })
        .sort((a, b) => b.score - a.score);
};

// --- network / cache -------------------------------------------------------

const loadMetaCache = () => {
    try {
        const value = JSON.parse(globalThis.localStorage?.getItem(META_CACHE_KEY) ?? '{}');
        return value && typeof value === 'object' ? value : {};
    } catch {
        return {};
    }
};

const saveMetaCache = (cache) => {
    const entries = Object.entries(cache).sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0)).slice(0, META_CACHE_MAX);
    try {
        globalThis.localStorage?.setItem(META_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
        // storage full
    }
};

const slimMeta = (meta) => ({
    genres: Array.isArray(meta.genres) ? meta.genres : Array.isArray(meta.genre) ? meta.genre : [],
    director: Array.isArray(meta.director) ? meta.director : [],
    cast: Array.isArray(meta.cast) ? meta.cast.slice(0, 6) : [],
    at: Date.now(),
});

const fetchJson = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
};

const fetchSeedMetas = async (seeds) => {
    const cache = loadMetaCache();
    const now = Date.now();
    const missing = seeds.filter((seed) => !cache[seed.id] || now - (cache[seed.id].at ?? 0) > META_TTL_MS);
    await Promise.all(missing.map(async (seed) => {
        try {
            const { meta } = await fetchJson(`${CINEMETA}/meta/${seed.type}/${seed.id}.json`);
            if (meta) cache[seed.id] = slimMeta(meta);
        } catch {
            // keep going without this one
        }
    }));
    if (missing.length > 0) saveMetaCache(cache);
    return cache;
};

const fetchCandidates = async (profile, onlyType = null) => {
    const types = onlyType !== null ? [onlyType] : Object.keys(profile.types).filter((type) => ['movie', 'series'].includes(type));
    const genres = profile.genres.slice(0, TOP_GENRES).map(({ name }) => name);
    const requests = [];
    types.forEach((type) => genres.forEach((genre) => {
        ['top', 'imdbRating'].forEach((catalog) => {
            requests.push(fetchJson(`${CINEMETA}/catalog/${type}/${catalog}/genre=${encodeURIComponent(genre)}.json`)
                .then(({ metas }) => (Array.isArray(metas) ? metas : []))
                .catch(() => []));
        });
    }));
    return (await Promise.all(requests)).flat();
};

const toItem = (meta) => ({
    id: meta.id,
    type: meta.type,
    name: meta.name,
    poster: meta.poster ?? null,
    background: meta.background ?? null,
    posterShape: 'poster',
    deepLinks: {
        metaDetailsVideos: `#/detail/${meta.type}/${encodeURIComponent(meta.id)}`,
        metaDetailsStreams: meta.type === 'movie' ? `#/detail/movie/${encodeURIComponent(meta.id)}/${encodeURIComponent(meta.id)}` : null,
        player: null,
    },
});

// Profile (for statistics) and recommendations (for the board).
const recommend = async ({ limit = 20, items = readItems() } = {}) => {
    // Abandoned titles do not count as taste, and are not suggested again.
    const abandoned = abandonedIds();
    const seeds = seedsFrom(items.filter((item) => !abandoned.has(item._id)));
    if (seeds.length === 0) return { profile: null, items: [] };
    const metas = await fetchSeedMetas(seeds);
    const profile = buildProfile(seeds, metas);
    if (profile.genres.length === 0) return { profile, items: [] };
    const excluded = new Set([...items.map((item) => item._id), ...abandoned]);
    const scored = scoreCandidates(await fetchCandidates(profile), profile, excluded);
    return { profile, items: scored.slice(0, limit).map(({ meta }) => toItem(meta)) };
};

// Titles like one title: same type, its genres and people.
const similarTo = async ({ id, type }, limit = 12) => {
    if (!isImdb(id) || !['movie', 'series'].includes(type)) return [];
    const seed = { id, type, weight: 1 };
    const metas = await fetchSeedMetas([seed]);
    const profile = buildProfile([seed], metas);
    if (profile.genres.length === 0) return [];
    const scored = scoreCandidates(await fetchCandidates(profile, type), profile, new Set([id, ...abandonedIds(), ...seenIds()]));
    return scored.slice(0, limit).map(({ meta }) => toItem(meta));
};

// Collection of the title's (first) director: Cinemeta search by name,
// kept only where the director really is credited, oldest first.
const moreFromDirector = async ({ id, type }, limit = 20) => {
    if (!isImdb(id) || type !== 'movie') return { director: null, items: [] };
    const metas = await fetchSeedMetas([{ id, type }]);
    const director = metas[id]?.director?.[0] ?? null;
    if (director === null) return { director: null, items: [] };
    const results = await fetchJson(`${CINEMETA}/catalog/movie/top/search=${encodeURIComponent(director)}.json`)
        .then(({ metas }) => (Array.isArray(metas) ? metas : []))
        .catch(() => []);
    const candidates = results.filter((meta) => isImdb(meta.id) && meta.id !== id);
    const details = await fetchSeedMetas(candidates.map((meta) => ({ id: meta.id, type: 'movie' })));
    const year = (meta) => parseInt(meta.releaseInfo, 10) || 9999;
    const items = candidates
        .filter((meta) => (details[meta.id]?.director ?? []).includes(director))
        .sort((a, b) => year(a) - year(b))
        .slice(0, limit)
        .map(toItem);
    const seen = seenIds();
    return { director, items: items.map((item) => ({ ...item, watched: seen.has(item.id) })) };
};

const tasteFromCache = (items = readItems()) => {
    const seeds = seedsFrom(items);
    return seeds.length > 0 ? buildProfile(seeds, loadMetaCache()) : null;
};

module.exports = { seenIds, seedWeight, seedsFrom, buildProfile, scoreCandidates, toItem, recommend, similarTo, moreFromDirector, tasteFromCache, fetchSeedMetas };
