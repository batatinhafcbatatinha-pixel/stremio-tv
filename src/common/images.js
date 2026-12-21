// TVs draw the interface at 1920x1080 even on a 4K panel (only the video is
// 4K), and a poster there is ~175x260 px: the 300x450 "small" size is still
// sharper than that. The 500x750 "medium" one cost 300-700 ms of decoding per
// arrow press on the Samsung. TMDB sizes are brought down the same way.
const TMDB = /^(https:\/\/image\.tmdb\.org\/t\/p\/)(original|w\d+)(\/.+)$/;
const tmdb = (url, width) => {
    const match = TMDB.exec(url);
    if (match === null) return url;
    const [, base, size, file] = match;
    return size !== 'original' && Number(size.slice(1)) <= width ? url : `${base}w${width}${file}`;
};

export const poster = (url) => typeof url === 'string' && url.length > 0 ? tmdb(url.replace(/\/poster\/(small|medium|large)\//, '/poster/small/'), 342) : null;

// Logos are drawn ~500 px wide; TMDB's "original" can be 8000 px (633 ms to decode on the TV).
export const logo = (url) => typeof url === 'string' && url.length > 0 ? tmdb(url, 500) : null;

// The hero's box is ~1380x840 and drawn at 0.6x, then 0.9x (components/Hero.js): TMDB's
// 1280 px is plenty, and a third of the pixels of 1920 to fetch and decode.
export const background = (url) => typeof url === 'string' && url.length > 0 ? tmdb(url, 1280) : null;

// From the core's links, or the plain fields of a Cinemeta meta.
export const imdbRating = (item) => {
    const link = Array.isArray(item.links) ? item.links.find((candidate) => candidate.category === 'imdb') : null;
    const value = link ? link.name : item.imdbRating;
    return typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) ? value : null;
};

export const genres = (item) => {
    if (Array.isArray(item.links) && item.links.some((link) => link.category === 'Genres')) return item.links.filter((link) => link.category === 'Genres').map((link) => link.name);
    return Array.isArray(item.genres) ? item.genres : [];
};
