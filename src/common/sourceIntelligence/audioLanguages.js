// The languages a source is heard in, from what the addon wrote. The same
// rules in stremio-web, stremio-native and stremio-mobile.
const { streamText } = require('./analyze');

const COUNTRY_LANGUAGES = {
    BR: 'pt-BR', PT: 'pt', GB: 'en', US: 'en', ES: 'es', MX: 'es-MX', FR: 'fr', DE: 'de', IT: 'it', JP: 'ja', KR: 'ko', CN: 'zh', TW: 'zh',
    RU: 'ru', UA: 'uk', IN: 'hi', NL: 'nl', PL: 'pl', TR: 'tr', SE: 'sv', DK: 'da', NO: 'no', FI: 'fi', CZ: 'cs', HU: 'hu', RO: 'ro', GR: 'el',
};
// Only when the addon gives no flags (Torrentio reads these words itself).
const WORDS = [
    [/\b(eng|english|ingl[eê]s)\b/i, 'en'],
    [/\b(ita|italian)\b/i, 'it'],
    [/\b(french|truefrench|vff|vfq)\b/i, 'fr'],
    [/\b(castellano|spanish|espa[nñ]ol)\b/i, 'es'],
    [/\blatino\b/i, 'es-MX'],
    [/\bgerman\b/i, 'de'],
    [/\bhindi\b/i, 'hi'],
    [/\b(rus|russian)\b/i, 'ru'],
    [/\b(japanese|jpn)\b/i, 'ja'],
    [/\b(korean|kor)\b/i, 'ko'],
];
const DUBBED = /(^|[^a-z])(dublad[oa]|nacional|pt-?br|brazilian|portugu[eê]s[ -]?br)(?![a-z])/i;
const DUAL = /\b(dual|multi)([ ._-]?([aá]udio|lat))?\b(?![ ._-]?subs?)/i;
const SUBTITLED = /\b(legendad[oa]|leg)\b/i;
const EUROPEAN = /\b(pt-?pt|portugal|european portuguese)\b/i;
const FRENCH_SUBS = /\b(vostfr|subfrench)\b/i;
// "Sub ITA ENG", "multisub (ita eng)": the languages after it are of the subtitles.
const SUBS_PART = /(^|[^a-z])(multi[ ._-]?)?subs?(titles?|bed)?[ ._:-]+.*$/gim;
const CYRILLIC = /[\u0400-\u04FF]/;
// More flags than this are the subtitles' (a release with 24 was one film in English).
const MOST_FLAGS = 5;

const FLAG = /(?:\uD83C[\uDDE6-\uDDFF]){2}/g;
const letter = (code) => String.fromCharCode(65 + code - 0xDDE6);
const flagLanguages = (text) => (text.match(FLAG) || [])
    .map((flag) => letter(flag.charCodeAt(1)) + letter(flag.charCodeAt(3)))
    .map((country) => COUNTRY_LANGUAGES[country] || country);

// original: the title's own language (originalLanguage.js), when known. A
// release that says nothing carries it, and "dual" is it plus a dub.
const audioLanguages = (stream, original = null) => {
    if (!stream || stream.externalUrl || stream.ytId) return [];
    const text = streamText(stream);
    const flags = flagLanguages(text);
    let found = Array.from(new Set(flags)).length > MOST_FLAGS ? [] : flags;
    const spoken = text.replace(SUBS_PART, ' ');
    const dubbed = DUBBED.test(spoken);
    if (flags.length === 0) found = WORDS.filter(([pattern]) => pattern.test(spoken)).map(([, language]) => language);
    if (dubbed) found = ['pt-BR'].concat(found);
    else if (SUBTITLED.test(text)) found = found.filter((language) => language !== 'pt' && language !== 'pt-BR');
    if (FRENCH_SUBS.test(text)) found = found.filter((language) => language !== 'fr');
    // Addons write Portugal's flag for any Portuguese, and it is nearly always Brazil's.
    found = found.map((language) => (language === 'pt' ? (EUROPEAN.test(text) && !dubbed ? 'pt-PT' : 'pt-BR') : language));
    if (found.length === 0 && CYRILLIC.test(text)) found = ['ru'];
    if (original && (found.length === 0 || DUAL.test(spoken))) found.push(original);
    return Array.from(new Set(found)).sort((a, b) => (b === 'pt-BR') - (a === 'pt-BR') || (b === original) - (a === original));
};

// The release brings Portuguese subtitles of its own, when it says so.
const PORTUGUESE_SUBS = /\bsubs?(titles?)?[ ._:([-]+([a-z]{2,10}[ ._,/-]+){0,6}(pt|por|ptbr|portugu[eê]s|portuguese)\b/i;
const ownPortugueseSubs = (stream) => {
    const text = streamText(stream);
    const flags = flagLanguages(text);
    const many = new Set(flags).size > MOST_FLAGS;
    return SUBTITLED.test(text) || PORTUGUESE_SUBS.test(text) || (many && (flags.includes('pt') || flags.includes('pt-BR')));
};

// Choices of this TV, both off at first.
const DUBBED_FIRST = 'tv.dubbedFirst';
const PORTUGUESE_ONLY = 'tv.portugueseOnly';
const readChoice = (key) => {
    try {
        return globalThis.localStorage.getItem(key) === '1';
    } catch (error) {
        return false;
    }
};
const saveChoice = (key, enabled) => {
    try {
        globalThis.localStorage.setItem(key, enabled ? '1' : '0');
    } catch (error) {
        // storage unavailable
    }
};

// entries: { stream, item (rank.js), audio }.
// Those heard in Brazilian Portuguese before the rest, each part in its order.
// One filmed in a cinema stays where it was.
const dubbedFirst = (entries) => {
    const first = (entry) => entry.audio.includes('pt-BR') && entry.item.facts.source !== 'cam';
    return entries.filter(first).concat(entries.filter((entry) => !first(entry)));
};
// subtitles: whether the addons have Portuguese for the title
// (portugueseSubtitles.js); only a clear no takes sources away.
const portugueseOnly = (entries, subtitles) => (subtitles !== false ? entries
    : entries.filter(({ audio, stream }) => audio.some((language) => language.startsWith('pt')) || ownPortugueseSubs(stream)));

module.exports = { audioLanguages, ownPortugueseSubs, dubbedFirst, portugueseOnly, readChoice, saveChoice, DUBBED_FIRST, PORTUGUESE_ONLY };
