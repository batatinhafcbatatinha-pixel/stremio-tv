// The subtitle last chosen for a few files, already lined up with the speech,
// so a film opened again has it at once instead of after the addons answer
// and the timing is checked again (seconds; minutes over a big torrent).
// Kept per file (a release has its own timing), the last few only, and
// dropped when unused for a while.
const KEY = 'subtitles.cache';
const MAX_ENTRIES = 3;
const MAX_AGE_MS = 21 * 24 * 60 * 60 * 1000;

// The file a subtitle was lined up for: the title or episode and the stream.
export const subtitleCacheKey = (videoId, stream) => {
    if (!videoId || !stream) return null;
    if (typeof stream.infoHash === 'string') return `${videoId}|${stream.infoHash.toLowerCase()}:${typeof stream.fileIdx === 'number' ? stream.fileIdx : -1}`;
    return typeof stream.url === 'string' ? `${videoId}|${stream.url}` : null;
};

const read = (now) => {
    try {
        const entries = JSON.parse(window.localStorage.getItem(KEY) || '[]');
        return Array.isArray(entries) ? entries.filter((entry) => entry && entry.key && entry.track && now - entry.at < MAX_AGE_MS) : [];
    } catch (error) {
        return [];
    }
};

const write = (entries) => {
    // A full storage drops the oldest until it fits.
    for (let count = entries.length; count >= 0; count -= 1) {
        try {
            if (count === 0) window.localStorage.removeItem(KEY);
            else window.localStorage.setItem(KEY, JSON.stringify(entries.slice(0, count)));
            return;
        } catch (error) {
            // storage full: try with fewer
        }
    }
};

// { id, lang, label, provider, origin, release, content } or null. Reading
// counts as use: the entry moves to the front with a fresh date.
export const cachedSubtitle = (key, now = Date.now()) => {
    if (!key) return null;
    const entries = read(now);
    const entry = entries.find((candidate) => candidate.key === key);
    if (!entry) return null;
    write([{ ...entry, at: now }].concat(entries.filter((candidate) => candidate !== entry)));
    return entry.track;
};

export const saveSubtitle = (key, track, now = Date.now()) => {
    if (!key || !track || typeof track.content !== 'string') return;
    const { id, lang, label, provider, origin, release, content } = track;
    const entries = read(now).filter((entry) => entry.key !== key);
    write([{ key, at: now, track: { id, lang, label, provider, origin, release, content } }].concat(entries).slice(0, MAX_ENTRIES));
};
