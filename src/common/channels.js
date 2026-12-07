// Live TV: tuning a channel and switching with CH+/CH-.
// A channel opens its details with ?autoplay=1 and the first playable source
// starts at once. The neighbours come from the catalog row the channel was
// picked in (remembered here), or from the addon's own ◀/▶ links in a
// "Canais"/"Channels" category (as the web fork does).

const CATEGORIES = ['canais', 'channels'];
const MARKERS = { previous: '◀', next: '▶' };

// Straight to the channel's sources (its video id is its own id): the meta
// is not needed to play, and some addons fail to give it.
export const tuneHref = (type, id) => `#/detail/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${encodeURIComponent(id)}?autoplay=1`;

export const linkHref = (links, direction) => {
    const marker = MARKERS[direction];
    if (!Array.isArray(links) || !marker) return null;
    const link = links.find((item) => item !== null && typeof item === 'object' &&
        typeof item.category === 'string' && CATEGORIES.indexOf(item.category.toLowerCase()) !== -1 &&
        typeof item.name === 'string' && item.name.trim().indexOf(marker) === 0 &&
        typeof item.url === 'string' && /^stremio:\/\/\/detail\//.test(item.url));
    return link ? `#${link.url.replace(/^stremio:\/\//, '')}?autoplay=1` : null;
};

// First source the player can open (not an external page).
export const firstPlayable = (groups) => {
    const list = Array.isArray(groups) ? groups : [];
    for (let index = 0; index < list.length; index += 1) {
        const content = list[index] && list[index].content;
        if (!content || content.type !== 'Ready' || !Array.isArray(content.content)) continue;
        const stream = content.content.find((item) => item && item.deepLinks && typeof item.deepLinks.player === 'string' &&
            (typeof item.url === 'string' || typeof item.ytId === 'string' || typeof item.infoHash === 'string'));
        if (stream) return stream;
    }
    return null;
};

let lineup = [];

// The row a channel was picked in: [{ type, id }].
export const setLineup = (channels) => {
    lineup = Array.isArray(channels) ? channels.map(({ type, id }) => ({ type, id })) : [];
};

// The next (+1) or previous (-1) channel after `id`, wrapping around.
export const neighbourHref = (id, step, links) => {
    const index = lineup.findIndex((channel) => channel.id === id);
    if (index !== -1 && lineup.length > 1) {
        const next = lineup[(index + step + lineup.length) % lineup.length];
        return tuneHref(next.type, next.id);
    }
    return linkHref(links, step > 0 ? 'next' : 'previous');
};
