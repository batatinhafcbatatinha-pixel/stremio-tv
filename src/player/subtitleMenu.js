// Subtitles menu in two steps: languages first, then the tracks of the
// chosen language grouped by provider. Portuguese from Brazil (pob) and
// from Portugal (por) are different languages here.

// ISO 639-2 (B and T) and common variants -> one key per language.
const ALIASES = {
    pt: 'por', 'pt-pt': 'por', 'pt-br': 'pob', ptbr: 'pob', pb: 'pob', bra: 'pob',
    en: 'eng', es: 'spa', 'es-419': 'spa', spn: 'spa', ea: 'spa', fr: 'fre', fra: 'fre', de: 'ger', deu: 'ger',
    it: 'ita', nl: 'dut', nld: 'dut', ru: 'rus', pl: 'pol', tr: 'tur', ar: 'ara', he: 'heb', el: 'gre', ell: 'gre',
    ro: 'rum', ron: 'rum', hu: 'hun', cs: 'cze', ces: 'cze', sk: 'slo', slk: 'slo', sl: 'slv', hr: 'hrv', sr: 'srp',
    scc: 'srp', bg: 'bul', uk: 'ukr', da: 'dan', sv: 'swe', no: 'nor', nb: 'nor', nob: 'nor', fi: 'fin',
    ja: 'jpn', ko: 'kor', zh: 'chi', zho: 'chi', 'zh-cn': 'chi', 'zh-tw': 'chi', ze: 'chi', vi: 'vie', th: 'tha',
    id: 'ind', ms: 'may', msa: 'may', hi: 'hin', fa: 'per', fas: 'per', et: 'est', lv: 'lav', lt: 'lit',
    is: 'ice', isl: 'ice', ca: 'cat', eu: 'baq', eus: 'baq', gl: 'glg', sq: 'alb', sqi: 'alb', mk: 'mac', mkd: 'mac',
    bs: 'bos', ka: 'geo', kat: 'geo', bn: 'ben', ta: 'tam', te: 'tel', ur: 'urd',
};

// Names without Intl.DisplayNames (webOS 5 runs Chrome 68).
const NAMES = {
    pob: ['Português (Brasil)', 'Portuguese (Brazil)'], por: ['Português (Portugal)', 'Portuguese (Portugal)'], eng: ['Inglês', 'English'], spa: ['Espanhol', 'Spanish'],
    fre: ['Francês', 'French'], ger: ['Alemão', 'German'], ita: ['Italiano', 'Italian'], dut: ['Holandês', 'Dutch'],
    rus: ['Russo', 'Russian'], pol: ['Polonês', 'Polish'], tur: ['Turco', 'Turkish'], ara: ['Árabe', 'Arabic'],
    heb: ['Hebraico', 'Hebrew'], gre: ['Grego', 'Greek'], rum: ['Romeno', 'Romanian'], hun: ['Húngaro', 'Hungarian'],
    cze: ['Tcheco', 'Czech'], slo: ['Eslovaco', 'Slovak'], slv: ['Esloveno', 'Slovenian'], hrv: ['Croata', 'Croatian'],
    srp: ['Sérvio', 'Serbian'], bul: ['Búlgaro', 'Bulgarian'], ukr: ['Ucraniano', 'Ukrainian'], dan: ['Dinamarquês', 'Danish'],
    swe: ['Sueco', 'Swedish'], nor: ['Norueguês', 'Norwegian'], fin: ['Finlandês', 'Finnish'], jpn: ['Japonês', 'Japanese'],
    kor: ['Coreano', 'Korean'], chi: ['Chinês', 'Chinese'], vie: ['Vietnamita', 'Vietnamese'], tha: ['Tailandês', 'Thai'],
    ind: ['Indonésio', 'Indonesian'], may: ['Malaio', 'Malay'], hin: ['Hindi', 'Hindi'], per: ['Persa', 'Persian'],
    est: ['Estoniano', 'Estonian'], lav: ['Letão', 'Latvian'], lit: ['Lituano', 'Lithuanian'], ice: ['Islandês', 'Icelandic'],
    cat: ['Catalão', 'Catalan'], baq: ['Basco', 'Basque'], glg: ['Galego', 'Galician'], alb: ['Albanês', 'Albanian'],
    mac: ['Macedônio', 'Macedonian'], bos: ['Bósnio', 'Bosnian'], geo: ['Georgiano', 'Georgian'], ben: ['Bengali', 'Bengali'],
    tam: ['Tâmil', 'Tamil'], tel: ['Telugo', 'Telugu'], urd: ['Urdu', 'Urdu'],
};

const UNKNOWN = 'und';

// "Portuguese (BR)", "English", "Português": names some addons send as the code.
const BY_NAME = Object.keys(NAMES).reduce((names, key) => {
    NAMES[key].forEach((name) => { names[name.toLowerCase()] = key; });
    return names;
}, { português: 'por', portuguese: 'por', brazilian: 'pob', 'brazilian portuguese': 'pob', castilian: 'spa', farsi: 'per' });

// Addons tag Brazilian Portuguese in the code or only in the label
// ("Português (Brasil) · OpenSubtitles" with lang "por").
const BRAZILIAN = /bra[sz]il|\(br\)|\bpt-?br\b|\bpob\b/i;

const languageKey = (lang) => {
    const code = String(lang || '').trim().toLowerCase().replace('_', '-');
    if (!code || code === 'und' || code === 'unknown') return UNKNOWN;
    if (ALIASES[code] || NAMES[code]) return ALIASES[code] || code;
    if (BRAZILIAN.test(code) && /^(pt|por|portugu)/.test(code)) return 'pob';
    const name = /^[^\s(#\d]+(?: [a-z]+)?/.exec(code);
    if (name && (BY_NAME[name[0]] || BY_NAME[name[0].split(' ')[0]])) return BY_NAME[name[0]] || BY_NAME[name[0].split(' ')[0]];
    // "ENG #1 23.976→25", "pt-BR (forced)": the code is the first word.
    const word = (/^[a-z]{2,3}(?:-[a-z0-9]{2,4})?(?![a-z])/.exec(code) || [code])[0];
    return ALIASES[word] || ALIASES[word.split('-')[0]] || word;
};

// The language of a track, reading the label when the code says only "Portuguese".
const trackLanguage = (track) => {
    const key = languageKey(track.lang);
    return key === 'por' && BRAZILIAN.test(`${track.label || ''} ${track.origin || ''}`) ? 'pob' : key;
};

// The menu key for the account's subtitle language: plain "por" asks for
// Brazilian Portuguese first (trackPrefs), "pt-pt" for Portugal's.
const preferredLanguage = (wanted) => {
    const code = String(wanted || '').trim().toLowerCase().replace('_', '-');
    if (!code) return null;
    if (code === 'por' || code === 'pt') return 'pob';
    return languageKey(code);
};

const languageName = (key, portuguese) => {
    if (key === UNKNOWN) return portuguese ? 'Outro idioma' : 'Other language';
    const known = NAMES[key];
    if (known) return known[portuguese ? 0 : 1];
    return key.toUpperCase();
};

// Tracks the menu shows: { id: 'e:<id>' | 'x:<id>', lang, label, provider, release, synced, selected }.
const menuTracks = (state, embeddedProvider) => []
    .concat((state.subtitlesTracks || []).map((track) => ({
        id: `e:${track.id}`, lang: track.lang, key: trackLanguage(track), label: track.label || track.lang, provider: embeddedProvider,
        selected: track.id === state.selectedSubtitlesTrackId,
    })))
    .concat((state.extraSubtitlesTracks || []).map((track) => ({
        id: `x:${track.id}`, lang: track.lang, key: trackLanguage(track), label: track.label || track.lang,
        provider: track.provider || track.origin || '',
        release: track.release || null,
        synced: String(track.id).startsWith('AUTOSYNC_'),
        selected: track.id === state.selectedExtraSubtitlesTrackId,
    })));

// One row per language: the playing one first, then the UI language,
// English, and the rest by name.
const languageRows = (tracks, portuguese) => {
    const rows = new Map();
    tracks.forEach((track) => {
        const key = track.key || trackLanguage(track);
        const row = rows.get(key) || { key, name: languageName(key, portuguese), count: 0, selected: false };
        row.count += 1;
        row.selected = row.selected || track.selected;
        rows.set(key, row);
    });
    const rank = (row) => row.selected ? 0 : row.key === (portuguese ? 'pob' : 'eng') ? 1 : row.key === 'eng' ? 2 : row.key === UNKNOWN ? 4 : 3;
    return Array.from(rows.values()).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
};

// "pob", "English" or "Português (Brasil)": the language itself.
const isLanguageName = (part, key, languageLabel) => {
    const text = part.toLowerCase();
    return languageKey(part) === key || [languageLabel].concat(NAMES[key] || [])
        .some((name) => text === name.toLowerCase() || text.startsWith(`${name.toLowerCase()} (`));
};

// "English · BSPlayer · made for this file · sync" -> "BSPlayer · made for this file":
// the language and provider are already the menu's title and group.
const shortLabel = (track, languageLabel) => {
    if (track.release) return track.release;
    const parts = String(track.label || '').split(' · ').map((part) => part.trim()).filter(Boolean);
    const rest = parts.filter((part, index) => part !== 'sync' &&
        !(index === 0 && isLanguageName(part, track.key || trackLanguage(track), languageLabel)) &&
        part !== track.provider);
    return rest.length ? rest.join(' · ') : null;
};

// Tracks of one language, grouped by provider in order of first appearance.
// Tracks labelled only with their language are numbered ("Português 2"),
// with the name the language row shows when given.
const providerGroups = (tracks, key, portuguese, label) => {
    const name = label || languageName(key, portuguese);
    const groups = new Map();
    tracks.filter((track) => (track.key || trackLanguage(track)) === key).forEach((track) => {
        const provider = track.provider || '';
        if (!groups.has(provider)) groups.set(provider, []);
        groups.get(provider).push(track);
    });
    return Array.from(groups, ([provider, items]) => ({
        provider,
        tracks: items.map((track, index) => ({ ...track, short: shortLabel(track, name) || `${name} ${index + 1}` })),
    }));
};

module.exports = { languageKey, trackLanguage, preferredLanguage, languageName, menuTracks, languageRows, providerGroups, shortLabel, UNKNOWN };
