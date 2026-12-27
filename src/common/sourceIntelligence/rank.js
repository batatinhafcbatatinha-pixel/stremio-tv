// Copyright (C) 2017-2026 Smart code 203358507

const { analyzeStream } = require('./analyze');
const { compatibilityIssues } = require('./capabilities');
const { speedMbps } = require('./networkSpeed');
const { needsConversion } = require('./serverProfile');

const SORTS = ['addon', 'best', 'recommended', 'quality', 'compatibility', 'seeders', 'size', 'audio'];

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

// Video bitrate (Mbps) from the file size and the runtime; null when unknown
// or absurd (a season pack's size over one episode's runtime).
const bitrateMbps = (facts, runtimeMs) => {
    if (facts.size === null || !(runtimeMs > 0)) return null;
    const mbps = facts.size * 8 / (runtimeMs / 1000) / 1000000;
    return mbps > 0.3 && mbps < 150 ? mbps : null;
};

// What a release of that resolution usually needs.
const typicalMbps = (resolution) => resolution >= 2160 ? 20 : resolution >= 1080 ? 8 : resolution >= 720 ? 4 : 1.5;

// How fast an uncached torrent arrives in a bad case (the worst quarter),
// measured on real swarms: 33 Torrentio torrents downloaded for 50 s each on
// a 60 Mbps line. With 15 listed seeders or fewer, most sent nothing; 16 to
// 60 sent about 10 Mbps in a bad case, more than 60 about 23. Listed seeders
// are often gone, so the count says how likely a swarm is alive more than how
// fast it is. A pack's seeders mostly fetch its other films.
const listedSeeders = (facts) => (facts.pack ? PACK_SHARE : 1) * (facts.seeders ?? UNKNOWN_SEEDERS);
const torrentMbps = (listed, internetMbps) => (
    listed <= 5 ? 0 : TORRENT_SHARE * internetMbps * (1 - Math.exp(-(listed - 5) / 40))
);
// How likely the swarm is alive at all: none of 12 torrents with 15 listed
// seeders or fewer reliably sent anything, a third of those with 16 to 60
// sent next to nothing, all of those with more than 60 played.
const aliveChance = (listed) => (listed <= 5 ? 0 : 1 - Math.exp(-(listed - 5) / 25));
// Packs (dozens of films): none of them sent the film asked for.
const PACK_SHARE = 0.02;
// Margin over the bitrate: small for torrents (their arrival is already a
// bad case), larger for links (the line speed is learnt from peaks).
const TORRENT_HEADROOM = 1.2;
const LINK_HEADROOM = 1.5;
// Losing to any file that plays: more than 4K and HDR add to the picture.
const STALL_PENALTY = 25;
// What a large swarm delivers in a bad case, as a share of the line.
const TORRENT_SHARE = 0.4;
// Seeders unknown (addons that do not list them): a modest swarm.
const UNKNOWN_SEEDERS = 20;

const arrivalMbps = (facts, internetMbps) => (
    facts.torrent && !facts.cached ? torrentMbps(listedSeeders(facts), internetMbps) : internetMbps
);

// A release whose first audio is another language (a Russian tracker's dub)
// for a user whose language is not there.
// About what an extra step of bitrate and size add: a dub first is worse.
const FOREIGN_PENALTY = 10;
const foreignRelease = (facts, preferredLanguages) => (
    facts.cyrillic && !facts.languages.some((language) => preferredLanguages.includes(language) || language === 'pt-BR' || language === 'dual')
);

// Best combination: the best picture and bitrate that will play without
// stopping on this connection, with plenty of seeders, on this device.
const bestScore = (facts, issues, { runtimeMs, internetMbps, preferredLanguages = [] }) => {
    const bitrate = bitrateMbps(facts, runtimeMs) ?? typicalMbps(facts.resolution ?? 720);
    // The bad-case arrival must cover the bitrate with some margin; a file that
    // would stop to load is out of the running (no picture is worth that),
    // and the further from playing, the further down.
    const margin = facts.torrent && !facts.cached ? TORRENT_HEADROOM : LINK_HEADROOM;
    const headroom = arrivalMbps(facts, internetMbps) / (bitrate * margin);
    const stalls = headroom >= 1 ? 0 : STALL_PENALTY + 40 * (1 - headroom);
    // Among files that play, the swarm most likely to be alive.
    const swarm = facts.torrent && !facts.cached ?
        8 * (aliveChance(listedSeeders(facts)) - 1) - (facts.seeders === 0 ? 10 : 0)
        :
        2;
    const foreign = foreignRelease(facts, preferredLanguages) ? FOREIGN_PENALTY : 0;
    const ownLanguage = facts.languages.some((language) => preferredLanguages.includes(language)) ? 2 : 0;
    return qualityScore(facts) + 2 * Math.log2(1 + bitrate) + swarm - stalls - 4 * issues.length - foreign + ownLanguage;
};

// Without a server that converts (the TV's own, a phone's), what this TV
// cannot decode does not play at all: below everything that does.
const UNPLAYABLE_PENALTY = 60;

// context: { runtimeMs } of the movie or episode, for bitrates; { server }
// (serverProfile) that will download it, for its speed and what it converts.
const analyzeAll = (streams, caps, preferredLanguages = [], context = {}) => streams.map((stream, index) => {
    const facts = analyzeStream(stream);
    const issues = compatibilityIssues(facts, caps);
    const server = context.server ?? { kind: 'pc', transcodes: true };
    const internetMbps = context.internetMbps ?? speedMbps(server.kind);
    const unplayable = !server.transcodes && issues.some(needsConversion);
    const penalty = unplayable ? UNPLAYABLE_PENALTY : 0;
    return {
        stream,
        index,
        facts,
        issues,
        unplayable,
        scores: {
            quality: qualityScore(facts) - penalty,
            audio: audioScore(facts) - penalty,
            compatibility: compatibilityScore(facts, issues) - penalty,
            recommended: recommendedScore(facts, issues, preferredLanguages) - penalty,
            best: bestScore(facts, issues, { runtimeMs: context.runtimeMs, internetMbps, preferredLanguages }) - penalty,
            size: facts.size !== null ? -facts.size - (unplayable ? 1e15 : 0) : -Infinity,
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
const chipsFor = ({ facts, issues, unplayable }) => {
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
    if (unplayable) {
        chips.push({ label: 'SOURCE_ISSUE_UNPLAYABLE', translate: true, kind: 'warning', issues });
    } else if (issues.length > 0) {
        const key = issues.some((issue) => issue.startsWith('codec') || issue === 'hdr:dv-only') ? 'SOURCE_ISSUE_TRANSCODE' : issues.some((issue) => issue.startsWith('audio')) ? 'SOURCE_ISSUE_AUDIO' : 'SOURCE_ISSUE_TONEMAP';
        chips.push({ label: key, translate: true, kind: 'warning', issues });
    }
    return chips;
};

// "92 min", "1h 32min", "2h": minutes in milliseconds, else null.
const runtimeMs = (runtime) => {
    if (typeof runtime === 'number') return runtime > 0 ? runtime * 60000 : null;
    if (typeof runtime !== 'string') return null;
    const hours = /(\d+)\s*h/i.exec(runtime);
    const minutes = /(\d+)\s*m/i.exec(runtime);
    const total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
    return total > 0 ? total * 60000 : null;
};

module.exports = { SORTS, analyzeAll, sortAnalyzed, chipsFor, formatSize, bitrateMbps, typicalMbps, qualityScore, audioScore, compatibilityScore, bestScore, runtimeMs };
