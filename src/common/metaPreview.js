// Artwork and synopsis for titles that come without them (Continue
// watching holds only name and poster): from Cinemeta, once per title.
const cache = new Map();

export const loadMetaPreview = (type, id) => {
    if (typeof id !== 'string' || !/^tt\d+$/.test(id) || (type !== 'movie' && type !== 'series')) return Promise.resolve(null);
    const key = `${type}/${id}`;
    if (!cache.has(key)) {
        cache.set(key, fetch(`https://v3-cinemeta.strem.io/meta/${key}.json`)
            .then((response) => (response.ok ? response.json() : null))
            .then((json) => (json && json.meta ? json.meta : null))
            .catch(() => null));
    }
    return cache.get(key);
};
