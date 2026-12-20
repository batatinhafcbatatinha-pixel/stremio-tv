const { preferredLanguage, trackLanguage } = require('./subtitleMenu');

const KEY = 'tv.secondarySubtitles';
const readSecondary = () => {
    try { return window.localStorage.getItem(KEY); } catch { return null; }
};
const saveSecondary = value => {
    try {
        if (value) window.localStorage.setItem(KEY, value);
        else window.localStorage.removeItem(KEY);
    } catch { /* Storage unavailable */ }
};

const languageRank = (track, primary, secondary) => {
    const lang = trackLanguage(track);
    if (primary && lang === preferredLanguage(primary)) return 2;
    if (secondary && lang === preferredLanguage(secondary)) return 1;
    return 0;
};

const automaticSubtitle = (embedded, extra, primary, secondary) => {
    let best = null;
    const consider = (track, internal) => {
        const rank = languageRank(track, primary, secondary);
        if (!rank) return;
        const verified = !String(track.id).startsWith('UNVERIFIED_');
        const score = (rank > 1 ? 100 : 0) + (verified ? 20 : 0) + rank * 3 + Number(internal);
        if (!best || score > best.score) best = { id: track.id, internal, score };
    };
    (embedded || []).forEach(track => consider(track, true));
    (extra || []).forEach(track => consider(track, false));
    return best;
};

module.exports = { readSecondary, saveSecondary, languageRank, automaticSubtitle };
