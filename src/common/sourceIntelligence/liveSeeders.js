// The seeders each torrent has right now, counted by the TV's own server from
// the trackers (webos/server, /seeders): an addon's number can be weeks old.
// Another server does not count them, and the addon's number stays.
const known = new Map(); // hash -> { at, seeders }
const KEEP_MS = 5 * 60 * 1000;
const KEEP_MOST = 2000;

// { hash: seeders } of those the trackers answered about; the rest is missing.
const countSeeders = (serverUrl, hashes, { now = Date.now, request = globalThis.fetch } = {}) => {
    const wanted = Array.from(new Set(hashes.map((hash) => hash.toLowerCase())));
    const asked = wanted.filter((hash) => !known.has(hash) || now() - known.get(hash).at > KEEP_MS);
    const answer = () => wanted.reduce((all, hash) => {
        const entry = known.get(hash);
        if (entry && entry.seeders !== null) all[hash] = entry.seeders;
        return all;
    }, {});
    if (asked.length === 0) return Promise.resolve(answer());
    return request(`${serverUrl.replace(/\/+$/, '')}/seeders`, { method: 'POST', body: JSON.stringify(asked) })
        .then((response) => (response.ok ? response.json() : {}))
        .then((counted) => {
            if (known.size > KEEP_MOST) known.clear();
            asked.forEach((hash) => known.set(hash, { at: now(), seeders: typeof counted[hash] === 'number' ? counted[hash] : null }));
            return answer();
        })
        .catch(() => ({}));
};

// The analyzed sources (rank.js) with the seeders counted now.
const withLiveSeeders = (analyzed, counted) => analyzed.map((item) => {
    const seeders = item.stream.infoHash ? counted[item.stream.infoHash.toLowerCase()] : undefined;
    return typeof seeders === 'number' ? { ...item, facts: { ...item.facts, seeders, listedSeeders: item.facts.seeders } } : item;
});

module.exports = { countSeeders, withLiveSeeders };
