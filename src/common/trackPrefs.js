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

// Portuguese rules of the web (subtitleLanguage.js): addons tag Brazilian
// Portuguese as pob, pt-BR, pt_br, bra or pb; it comes first for any
// Portuguese unless pt-PT itself was asked for.
const BRAZILIAN_CODES = ['pob', 'pt-br', 'pt_br', 'ptbr', 'bra', 'pb'];
const EUROPEAN_CODES = ['pt-pt', 'pt_pt'];
const PORTUGUESE_CODES = ['pt', 'por'].concat(BRAZILIAN_CODES, EUROPEAN_CODES);
const BRAZILIAN_LABEL = /brazil|brasil|\bbr\b|pt-?br/i;

const code = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

export const isBrazilian = (track) => {
    const lang = code(track.lang);
    if (BRAZILIAN_CODES.indexOf(lang) !== -1) return true;
    if (EUROPEAN_CODES.indexOf(lang) !== -1) return false;
    return BRAZILIAN_LABEL.test(`${track.label || ''} ${track.origin || ''}`);
};

// How well a track answers the wanted language: 0 no, 2 same language,
// 3 the preferred Portuguese variant.
export const languageScore = (track, wanted) => {
    const lang = code(track && track.lang);
    const want = code(wanted);
    if (!lang || !want) return 0;
    if (PORTUGUESE_CODES.indexOf(lang) !== -1 && PORTUGUESE_CODES.indexOf(want) !== -1) {
        const wantEuropean = EUROPEAN_CODES.indexOf(want) !== -1;
        return isBrazilian(track) === !wantEuropean ? 3 : 2;
    }
    return lang === want ? 2 : 0;
};

// Among tracks of the same language, the ones made by people for this very
// file, then by people for the closest release (useHumanSubtitles).
const priority = (track) => {
    const id = typeof track.id === 'string' ? track.id : '';
    return id.indexOf('HUMAN_EXACT_') === 0 ? 0.2 : id.indexOf('HUMAN_') === 0 ? 0.1 : 0;
};

export const bestTrack = (tracks, wanted) => {
    let best = null;
    let bestScore = 0;
    tracks.forEach((track) => {
        const language = languageScore(track, wanted);
        const score = language > 0 ? language + priority(track) : 0;
        if (score > bestScore) {
            best = track;
            bestScore = score;
        }
    });
    return best;
};
