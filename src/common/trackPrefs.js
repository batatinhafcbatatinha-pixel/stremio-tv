// Audio and subtitle language chosen per title (a series keeps them for
// every episode), kept on this TV. And the order of preference among tracks
// of the wanted language: Brazilian Portuguese first for any Portuguese.
const KEY = 'tv.tracks';

const load = () => {
    try {
        const value = JSON.parse(window.localStorage.getItem(KEY) || '{}');
        return value !== null && typeof value === 'object' ? value : {};
    } catch (error) {
        return {};
    }
};

export const titlePrefs = (metaId) => (metaId && load()[metaId]) || {};

export const saveTitlePref = (metaId, kind, lang) => {
    if (!metaId) return;
    const all = load();
    all[metaId] = { ...(all[metaId] || {}), [kind]: lang };
    try {
        window.localStorage.setItem(KEY, JSON.stringify(all));
    } catch (error) {
        // storage full or unavailable
    }
};

const PT = /^(pt|por|pob|pt-br|ptbr)/;
const BRAZIL = /^(pob|pt-br|ptbr|pt_br)$/;

// How well a track's language answers the wanted one: 0 no, 1 same family
// (any Portuguese), 2 exact, 3 Brazilian when Portuguese is wanted.
export const languageScore = (lang, wanted) => {
    if (typeof lang !== 'string' || typeof wanted !== 'string') return 0;
    const a = lang.toLowerCase();
    const b = wanted.toLowerCase();
    if (PT.test(a) && PT.test(b)) {
        if (BRAZIL.test(a) || /brasil|brazil/i.test(lang)) return 3;
        return a === b ? 2 : 1;
    }
    return a === b ? 2 : 0;
};

export const bestTrack = (tracks, wanted) => {
    let best = null;
    let bestScore = 0;
    tracks.forEach((track) => {
        const score = Math.max(languageScore(track.lang, wanted), /brasil|brazil|pt-br/i.test(track.label || '') && PT.test(String(wanted).toLowerCase()) ? 3 : 0);
        if (score > bestScore) {
            best = track;
            bestScore = score;
        }
    });
    return best;
};
