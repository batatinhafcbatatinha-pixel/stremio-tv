// Copyright (C) 2017-2026 Smart code 203358507

// Reads what addons write about a stream (name, title/description, file
// name, size hints) into structured facts. Addons do not share a format, so
// this relies on release naming conventions and the usual emoji markers
// (👤 seeders, 💾 size, flags for languages).

const RESOLUTIONS = [
    [/\b(2160p|4k)\b/i, 2160],
    [/\b1440p\b/i, 1440],
    [/\b(1080p|1080i|fhd|full ?hd)\b/i, 1080],
    // After 1080p: "1080p UHD BluRay" is a 1080p file made from the 4K disc.
    [/\buhd\b/i, 2160],
    [/\b(720p|hd)\b/i, 720],
    [/\b(576p|540p|480p|sd|dvdrip)\b/i, 480],
    [/\b(360p|240p)\b/i, 360],
];

const CODECS = [
    [/\bav1\b/i, 'av1'],
    [/\b(hevc|[hx][ .]?265)\b/i, 'hevc'],
    [/\b(avc|[hx][ .]?264)\b/i, 'avc'],
    [/\bvp9\b/i, 'vp9'],
    [/\b(xvid|divx|mpeg-?2)\b/i, 'legacy'],
];

const SOURCES = [
    [/\bremux\b/i, 'remux'],
    [/\b(blu-?ray|bdrip|brrip|bd25|bd50)\b/i, 'bluray'],
    [/\b(web-?dl|webdl)\b/i, 'web-dl'],
    [/\b(web-?rip|web)\b/i, 'webrip'],
    [/\b(hdtv|pdtv|dsr)\b/i, 'hdtv'],
    [/\b(dvd-?rip|dvd)\b/i, 'dvd'],
    [/\b(cam|camrip|hdcam|ts|telesync|hdts|tc|telecine)\b/i, 'cam'],
];

// Best first.
const AUDIO = [
    [/\batmos\b/i, 'atmos'],
    [/\btrue-?hd\b/i, 'truehd'],
    [/\bdts[-. ]?(x|hd[-. ]?ma|hd)\b/i, 'dts-hd'],
    [/\b(dd\+|ddp|e-?ac-?3|dolby digital plus)/i, 'eac3'],
    [/\bdts(?:[ .]?\d[ .]\d)?\b/i, 'dts'],
    [/\b(dd(?:[ .]?\d[ .]\d)?|ac-?3|dolby digital)\b/i, 'ac3'],
    [/\bflac\b/i, 'flac'],
    [/\b(opus)\b/i, 'opus'],
    [/\baac(?:[ .]?\d[ .]\d)?\b/i, 'aac'],
    [/\bmp3\b/i, 'mp3'],
];

const FLAG_LANGUAGES = {
    '🇧🇷': 'pt-BR', '🇵🇹': 'pt-PT', '🇬🇧': 'en', '🇺🇸': 'en', '🇪🇸': 'es', '🇲🇽': 'es-MX', '🇫🇷': 'fr',
    '🇩🇪': 'de', '🇮🇹': 'it', '🇯🇵': 'ja', '🇰🇷': 'ko', '🇨🇳': 'zh', '🇷🇺': 'ru', '🇮🇳': 'hi', '🇳🇱': 'nl', '🇵🇱': 'pl', '🇹🇷': 'tr',
};

const WORD_LANGUAGES = [
    [/\b(pt-?br|dublado|nacional|brazilian|portugu[eê]s[ -]?br)\b/i, 'pt-BR'],
    [/\b(dual[ .-]?(audio|áudio))\b/i, 'dual'],
    [/\b(multi|multi[ .-]?audio)\b/i, 'multi'],
    [/\b(legendado|leg)\b/i, 'subs-pt'],
];

const UNITS = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };

const firstMatch = (table, text) => {
    const found = table.find(([pattern]) => pattern.test(text));
    return found ? found[1] : null;
};

const parseSize = (text) => {
    const marked = /💾\s*([\d.,]+)\s*(TB|GB|MB|KB)/i.exec(text) || /\b(?:size|tamanho)\s*[:=]?\s*([\d.,]+)\s*(TB|GB|MB|KB)\b/i.exec(text) || /\b([\d]+(?:[.,]\d+)?)\s*(TB|GB|MB)\b/i.exec(text);
    if (!marked) return null;
    const value = parseFloat(marked[1].replace(',', '.'));
    return isFinite(value) ? Math.round(value * UNITS[marked[2].toUpperCase()]) : null;
};

const parseSeeders = (text) => {
    const marked = /👤\s*(\d+)/.exec(text) || /\b(?:seeders?|seeds?|S)\s*[:=]\s*(\d+)/i.exec(text) || /⬆️?\s*(\d+)/.exec(text);
    return marked ? parseInt(marked[1], 10) : null;
};

const parseHdr = (text) => {
    const formats = [];
    if (/\b(dv|dovi|dolby[ .-]?vision)\b/i.test(text)) formats.push('DV');
    if (/\bhdr10(\+|plus|p)\b/i.test(text)) formats.push('HDR10+');
    else if (/\bhdr10\b/i.test(text)) formats.push('HDR10');
    else if (/\bhdr\b/i.test(text)) formats.push('HDR');
    if (/\bhlg\b/i.test(text)) formats.push('HLG');
    return formats;
};

const parseChannels = (text) => {
    const match = /\b([1-9])[ .]([0-2])(?:\b|ch)/.exec(text.replace(/\bH[ .]26[45]\b/gi, '').replace(/\b(DDP|DD|AAC|DTS|TRUEHD|ATMOS|EAC3|AC3)(\d)[ .]?(\d)/gi, '$1 $2.$3'));
    return match ? `${match[1]}.${match[2]}` : null;
};

const parseLanguages = (text) => {
    const languages = new Set();
    Object.entries(FLAG_LANGUAGES).forEach(([flag, language]) => {
        if (text.includes(flag)) languages.add(language);
    });
    WORD_LANGUAGES.forEach(([pattern, language]) => {
        if (pattern.test(text)) languages.add(language);
    });
    return Array.from(languages);
};

const streamText = (stream) => [
    stream.name,
    stream.title,
    stream.description,
    stream.behaviorHints && stream.behaviorHints.filename,
    stream.behaviorHints && stream.behaviorHints.bingeGroup,
].filter((part) => typeof part === 'string' && part.length > 0).join('\n');

// The release's name: the first line of the addon's text (Torrentio puts the
// torrent's name there and the file's name under it).
const releaseName = (stream) => {
    const text = (stream && (stream.title || stream.description)) || '';
    return text.split('\n').map((line) => line.trim()).find((line) => line.length > 0) || '';
};

// Russian trackers name their releases in Cyrillic; the first audio is a Russian dub.
const CYRILLIC = /[\u0400-\u04FF]/;
// A torrent of many films: its seeders mostly fetch the other files.
const PACK = /\b(collection|cole[çc][ãa]o|pack|trilog(y|ia)|quadrilogy|saga|part \d+ of \d+|\d{2,} (movies|films|videos|filmes))\b/i;

const analyzeStream = (stream) => {
    const text = streamText(stream || {});
    const release = releaseName(stream);
    const hints = (stream && stream.behaviorHints) || {};
    const size = typeof hints.videoSize === 'number' && hints.videoSize > 0 ? hints.videoSize : parseSize(text);
    return {
        resolution: firstMatch(RESOLUTIONS, text),
        codec: firstMatch(CODECS, text),
        hdr: parseHdr(text),
        tenBit: /\b10[ -]?bit\b/i.test(text),
        source: firstMatch(SOURCES, text),
        audio: firstMatch(AUDIO, text),
        // Codec under Atmos (TrueHD or DD+) decides playback support.
        audioBase: firstMatch(AUDIO.slice(1), text),
        channels: parseChannels(text),
        size,
        seeders: parseSeeders(text),
        languages: parseLanguages(text),
        cyrillic: CYRILLIC.test(release),
        pack: PACK.test(release),
        cached: /\[(RD|AD|PM|DL|TB|ED|OC|PKP|EN)\+\]|⚡|\b(cached|instant)\b/i.test(text),
        uncached: /\[(RD|AD|PM|DL|TB|ED|OC|PKP|EN) download\]|⏳|\buncached\b/i.test(text),
        torrent: typeof (stream && stream.infoHash) === 'string',
        youtube: typeof (stream && stream.ytId) === 'string',
        externalOnly: !!(stream && stream.externalUrl && !stream.url && !stream.infoHash),
    };
};

module.exports = { analyzeStream, parseSize, parseSeeders, parseChannels, parseHdr, parseLanguages, streamText };
