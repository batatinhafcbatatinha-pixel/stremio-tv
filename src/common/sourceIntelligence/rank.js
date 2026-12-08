// Copyright (C) 2017-2026 Smart code 203358507

const { analyzeStream } = require('./analyze');
const { compatibilityIssues } = require('./capabilities');

const SORTS = ['addon', 'recommended', 'quality', 'compatibility', 'seeders', 'size', 'audio'];

const SOURCE_SCORE = { remux: 6, bluray: 5, 'web-dl': 4, webrip: 3, hdtv: 2, dvd: 1, cam: -10 };
const AUDIO_SCORE = { atmos: 9, truehd: 8, 'dts-hd': 7, eac3: 5, dts: 4, flac: 4, ac3: 3, opus: 2, aac: 2, mp3: 1 };
const CHANNEL_SCORE = { '7.1': 3, '5.1': 2, '2.0': 0, '1.0': -1 };
const GB = 1024 ** 3;

const qualityScore = (facts) => (
    (facts.resolution ?? 600) / 100 +
    (facts.hdr.length > 0 ? 3 : 0) + (facts.hdr.includes('DV') ? 1 : 0) +
    (SOURCE_SCORE[facts.source] ?? 2) +
    (facts.size !== null ? Math.min(4, facts.size / (8 * GB)) : 0)
);

const audioScore = (facts) => (AUDIO_SCORE[facts.audio] ?? 2) + (CHANNEL_SCORE[facts.channels] ?? 0);

// Plays directly, starts fast, keeps going.
const compatibilityScore = (facts, issues) => (
    -5 * issues.length +
    (facts.cached ? 4 : 0) - (facts.uncached ? 3 : 0) +
    (facts.torrent && !facts.cached ? Math.min(3, Math.log10(1 + (facts.seeders ?? 0))) - (facts.seeders === 0 ? 5 : 0) : 0) +
    (facts.codec === 'avc' ? 1 : 0)
);

// Balance for the default pick: watchable quality the device handles well.
const recommendedScore = (facts, issues, preferredLanguages) => (
    qualityScore(facts) * 0.6 + compatibilityScore(facts, issues) + audioScore(facts) * 0.2 +
    (facts.languages.some((language) => preferredLanguages.includes(language)) ? 2 : 0) -
    (facts.size !== null && facts.size > 40 * GB ? 2 : 0)
);

const analyzeAll = (streams, caps, preferredLanguages = []) => streams.map((stream, index) => {
    const facts = analyzeStream(stream);
    const issues = compatibilityIssues(facts, caps);
    return {
        stream,
        index,
        facts,
        issues,
        scores: {
            quality: qualityScore(facts),
            audio: audioScore(facts),
            compatibility: compatibilityScore(facts, issues),
            recommended: recommendedScore(facts, issues, preferredLanguages),
            size: facts.size !== null ? -facts.size : -Infinity,
        },
    };
});

// Sorted copy; ties keep the addon order.
const sortAnalyzed = (analyzed, sort) => {
    if (sort === 'addon' || !SORTS.includes(sort)) return analyzed.slice();
    return analyzed.slice().sort((a, b) => {
        if (sort === 'seeders') {
            // Most seeders first; sources without a count (debrid links, HTTP) after them.
            const seeders = (item) => (typeof item.facts.seeders === 'number' ? item.facts.seeders : -1);
            return seeders(b) - seeders(a) || a.index - b.index;
        }
        if (sort === 'size') {
            // Smallest first among watchable (720p+) streams; unknown sizes last.
            const watchable = (item) => (item.facts.resolution === null || item.facts.resolution >= 720 ? 0 : 1);
            return watchable(a) - watchable(b) || b.scores.size - a.scores.size || a.index - b.index;
        }
        return b.scores[sort] - a.scores[sort] || a.index - b.index;
    });
};

const formatSize = (bytes) => {
    if (typeof bytes !== 'number') return null;
    return bytes >= GB ? `${(bytes / GB).toFixed(bytes >= 10 * GB ? 0 : 1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
};

const AUDIO_LABELS = { atmos: 'Atmos', truehd: 'TrueHD', 'dts-hd': 'DTS-HD', eac3: 'DD+', dts: 'DTS', flac: 'FLAC', ac3: 'DD', opus: 'Opus', aac: 'AAC', mp3: 'MP3' };
const CODEC_LABELS = { av1: 'AV1', hevc: 'HEVC', avc: 'H.264', vp9: 'VP9', legacy: 'XviD' };
const SOURCE_LABELS = { remux: 'REMUX', bluray: 'BluRay', 'web-dl': 'WEB-DL', webrip: 'WEBRip', hdtv: 'HDTV', dvd: 'DVD', cam: 'CAM' };

// Short chips for the stream row: [{ label, kind }].
const chipsFor = ({ facts, issues }) => {
    const chips = [];
    if (facts.resolution) chips.push({ label: facts.resolution >= 2160 ? '4K' : `${facts.resolution}p`, kind: 'resolution' });
    facts.hdr.forEach((format) => chips.push({ label: format === 'DV' ? 'Dolby Vision' : format, kind: 'hdr' }));
    if (facts.codec) chips.push({ label: CODEC_LABELS[facts.codec], kind: 'codec' });
    if (facts.source) chips.push({ label: SOURCE_LABELS[facts.source], kind: facts.source === 'cam' ? 'warning' : 'source' });
    if (facts.audio) chips.push({ label: [AUDIO_LABELS[facts.audio], facts.channels].filter(Boolean).join(' '), kind: 'audio' });
    if (facts.size !== null) chips.push({ label: formatSize(facts.size), kind: 'size' });
    if (facts.seeders !== null && facts.torrent) chips.push({ label: `👤 ${facts.seeders}`, kind: facts.seeders === 0 ? 'warning' : 'seeders' });
    if (facts.cached) chips.push({ label: '⚡', kind: 'cached' });
    facts.languages.filter((language) => language === 'pt-BR' || language === 'dual').forEach((language) => chips.push({ label: language === 'dual' ? 'Dual' : 'PT-BR', kind: 'language' }));
    if (issues.length > 0) {
        const key = issues.some((issue) => issue.startsWith('codec') || issue === 'hdr:dv-only') ? 'SOURCE_ISSUE_TRANSCODE' : issues.some((issue) => issue.startsWith('audio')) ? 'SOURCE_ISSUE_AUDIO' : 'SOURCE_ISSUE_TONEMAP';
        chips.push({ label: key, translate: true, kind: 'warning', issues });
    }
    return chips;
};

module.exports = { SORTS, analyzeAll, sortAnalyzed, chipsFor, formatSize, qualityScore, audioScore, compatibilityScore };
