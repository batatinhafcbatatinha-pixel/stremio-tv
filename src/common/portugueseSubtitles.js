// Whether the subtitle addons have Portuguese for a title: one of them serves
// any of its torrents, so a source without its own is still watchable.
const PORTUGUESE = /^(pt|por|pob|pb|bra)([-_ ]|$)|portugu/i;
const WAIT_MS = 10000;
const known = new Map(); // `${type}/${id}` -> promise

const servesSubtitles = ({ manifest }, type, id) => ((manifest && manifest.resources) || []).some((resource) => {
    if ((typeof resource === 'string' ? resource : resource.name) !== 'subtitles') return false;
    const types = resource.types || manifest.types || [];
    const prefixes = resource.idPrefixes || manifest.idPrefixes;
    return types.includes(type) && (!prefixes || prefixes.length === 0 || prefixes.some((prefix) => id.startsWith(prefix)));
});

// true or false; null when no addon answered (nothing is known, nothing goes).
const hasPortugueseSubtitles = (addons, type, id, request = globalThis.fetch.bind(globalThis)) => {
    const key = `${type}/${id}`;
    if (known.has(key)) return known.get(key);
    const asked = addons.filter((addon) => /\/manifest\.json$/.test(addon.transportUrl || '') && servesSubtitles(addon, type, id)).map((addon) => {
        const late = new Promise((resolve) => setTimeout(resolve, WAIT_MS, null));
        const answer = request(`${addon.transportUrl.slice(0, -'manifest.json'.length)}subtitles/${type}/${encodeURIComponent(id)}.json`)
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => (data && Array.isArray(data.subtitles) ? data.subtitles.some(({ lang }) => PORTUGUESE.test(lang || '')) : null))
            .catch(() => null);
        return Promise.race([answer, late]);
    });
    const found = Promise.all(asked).then((answers) => {
        const result = answers.includes(true) ? true : answers.includes(false) ? false : null;
        if (result === null) known.delete(key);
        return result;
    });
    known.set(key, found);
    return found;
};

module.exports = { hasPortugueseSubtitles };
