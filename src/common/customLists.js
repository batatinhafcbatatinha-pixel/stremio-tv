// Personal lists kept on this device: favourites, watch again, abandoned.
// ("Want to watch" is the Stremio library itself.) Abandoned titles leave
// "Continue watching" and the recommendations.

const STORAGE_KEY = 'lists.custom';
const EVENT = 'customlistschange';
const LISTS = ['favorites', 'rewatch', 'abandoned'];

const load = () => {
    try {
        const value = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '{}');
        return Object.fromEntries(LISTS.map((list) => [list, Array.isArray(value?.[list]) ? value[list].filter((item) => item && typeof item.id === 'string') : []]));
    } catch {
        return Object.fromEntries(LISTS.map((list) => [list, []]));
    }
};

const save = (lists) => {
    try {
        globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(lists));
    } catch {
        // storage full
    }
    if (typeof globalThis.dispatchEvent === 'function' && typeof globalThis.Event === 'function') {
        globalThis.dispatchEvent(new globalThis.Event(EVENT));
    }
};

const isInList = (lists, list, id) => (lists[list] ?? []).some((item) => item.id === id);

// Returns the new lists. "Abandoned" and "watch again" exclude each other.
const toggleInList = (lists, list, meta) => {
    if (!LISTS.includes(list) || !meta || typeof meta.id !== 'string') return lists;
    const next = { ...lists };
    if (isInList(lists, list, meta.id)) {
        next[list] = lists[list].filter((item) => item.id !== meta.id);
    } else {
        const entry = { id: meta.id, type: meta.type, name: meta.name, poster: meta.poster ?? null, addedAt: Date.now() };
        next[list] = [entry, ...lists[list]];
        const opposite = list === 'abandoned' ? 'rewatch' : list === 'rewatch' ? 'abandoned' : null;
        if (opposite) next[opposite] = lists[opposite].filter((item) => item.id !== meta.id);
    }
    return next;
};

const toggle = (list, meta) => {
    const next = toggleInList(load(), list, meta);
    save(next);
    return next;
};

const abandonedIds = () => new Set(load().abandoned.map((item) => item.id));

const toBoardItem = (entry) => ({
    id: entry.id,
    type: entry.type,
    name: entry.name,
    poster: entry.poster,
    posterShape: 'poster',
    deepLinks: {
        metaDetailsVideos: `#/detail/${entry.type}/${encodeURIComponent(entry.id)}`,
        metaDetailsStreams: entry.type === 'movie' ? `#/detail/movie/${encodeURIComponent(entry.id)}/${encodeURIComponent(entry.id)}` : null,
        player: null,
    },
});

module.exports = { LISTS, EVENT, load, save, isInList, toggleInList, toggle, abandonedIds, toBoardItem };
