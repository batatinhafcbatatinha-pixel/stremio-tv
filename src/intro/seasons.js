// What the TV remembers of the seasons it listened to: the theme, or while it
// is unknown the fingerprint of one episode to compare the next with, and the
// intros already found.
const KEY = 'intro.seasons';
const KEEP = 8; // seasons; a fingerprint of 10 minutes takes about 50 KB

const pack = (print) => {
    const bytes = new Uint8Array(print.buffer, print.byteOffset, print.byteLength);
    let text = '';
    for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
    return btoa(text);
};

const unpack = (text) => {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Uint32Array(bytes.buffer);
};

const readAll = () => {
    try {
        const saved = JSON.parse(window.localStorage.getItem(KEY));
        return Array.isArray(saved) ? saved : [];
    } catch (error) {
        return [];
    }
};

const seasonKey = ({ imdb, season }) => `${imdb}:${season}`;

const readSeason = (episode) => {
    const saved = readAll().find((item) => item.key === seasonKey(episode)) || {};
    return {
        theme: saved.theme ? unpack(saved.theme) : null,
        heard: saved.heard ? { episode: saved.heard.episode, print: unpack(saved.heard.print) } : null,
        found: saved.found || {},
    };
};

const saveSeason = (episode, { theme, heard, found }) => {
    const key = seasonKey(episode);
    const all = readAll().filter((item) => item.key !== key);
    all.unshift({
        key,
        found,
        theme: theme ? pack(theme) : null,
        heard: heard ? { episode: heard.episode, print: pack(heard.print) } : null,
    });
    // The oldest go first when the storage is full.
    for (let keep = KEEP; keep > 0; keep = Math.floor(keep / 2)) {
        try {
            window.localStorage.setItem(KEY, JSON.stringify(all.slice(0, keep)));
            return;
        } catch (error) {
            // no room
        }
    }
};

module.exports = { readSeason, saveSeason };
