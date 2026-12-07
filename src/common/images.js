// Smaller artwork for the TV: Metahub/TMDB posters and backdrops come in sizes.
export const poster = (url) => typeof url === 'string' && url.length > 0 ? url.replace(/\/poster\/(small|medium|large)\//, '/poster/medium/') : null;

export const background = (url) => typeof url === 'string' && url.length > 0 ? url : null;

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
