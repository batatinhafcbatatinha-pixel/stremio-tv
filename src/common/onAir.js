// The programme on air on a channel, from the guide its addon puts in the
// channel's meta (videos with startTime/endTime, as stremio-livetv does).
const CACHE_MS = 5 * 60 * 1000;
// stremio-livetv fills days without a schedule with blocks named like this:
// not a programme, so nothing is shown for them.
const NO_SCHEDULE = 'Sem programação';
const cache = new Map();

export const programmeAt = (videos, now = Date.now()) => {
    if (!Array.isArray(videos)) return null;
    for (let index = 0; index < videos.length; index += 1) {
        const video = videos[index];
        const start = Date.parse(video && video.startTime);
        const end = Date.parse(video && video.endTime);
        if (start <= now && now < end) {
            if (!video.title || video.title === NO_SCHEDULE) return null;
            return { title: video.title || video.name || '', start, end, progress: (now - start) / (end - start), minutesLeft: Math.ceil((end - now) / 60000) };
        }
    }
    return null;
};

// The channel's guide, at most once every few minutes per channel.
export const loadGuide = (addonUrl, type, id) => {
    if (typeof addonUrl !== 'string' || !id) return Promise.resolve(null);
    const base = addonUrl.replace(/\/manifest\.json$/, '').replace(/\/+$/, '');
    const key = `${base}|${type}|${id}`;
    const known = cache.get(key);
    if (known && Date.now() - known.at < CACHE_MS) return known.promise;
    const promise = fetch(`${base}/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`)
        .then((response) => (response.ok ? response.json() : null))
        .then((body) => (body && body.meta && Array.isArray(body.meta.videos) ? body.meta.videos : null))
        .catch(() => null);
    cache.set(key, { at: Date.now(), promise });
    return promise;
};
