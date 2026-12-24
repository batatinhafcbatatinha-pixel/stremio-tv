// Skip segments (recap, intro, credits) for episodes. Times in milliseconds.
// Sources, best first: marks made on this device, the companion service
// (its own marks, audio fingerprint detection, IntroDB and TheIntroDB), or
// TheIntroDB directly when the companion is not running.

const MARKS_KEY = 'skip.marks';
const EPISODE_ID = /^(tt\d+):(\d+):(\d+)$/;
const TYPES = ['recap', 'intro', 'outro'];

const parseEpisodeId = (id) => {
    const match = EPISODE_ID.exec(typeof id === 'string' ? id : '');
    return match ? { imdb: match[1], season: parseInt(match[2], 10), episode: parseInt(match[3], 10) } : null;
};

const validSegment = (segment) => segment !== null && typeof segment === 'object' &&
    TYPES.includes(segment.type) && Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.end > segment.start;

// One segment per type; earlier lists win.
const mergeSegments = (...lists) => {
    const byType = new Map();
    lists.forEach((list) => (Array.isArray(list) ? list : []).filter(validSegment).forEach((segment) => {
        if (!byType.has(segment.type)) byType.set(segment.type, segment);
    }));
    return Array.from(byType.values()).sort((a, b) => a.start - b.start);
};

const loadMarks = () => {
    try {
        const value = JSON.parse(globalThis.localStorage?.getItem(MARKS_KEY) ?? '{}');
        return value !== null && typeof value === 'object' ? value : {};
    } catch {
        return {};
    }
};

const localMarks = (episodeId) => {
    const marks = loadMarks()[episodeId];
    return marks ? Object.entries(marks).map(([type, { start, end }]) => ({ type, start, end, source: 'manual' })).filter(validSegment) : [];
};

const saveLocalMark = (episodeId, type, start, end) => {
    const marks = loadMarks();
    const episode = { ...(marks[episodeId] ?? {}) };
    if (start === null || end === null) {
        delete episode[type];
    } else {
        episode[type] = { start: Math.round(start), end: Math.round(end) };
    }
    if (Object.keys(episode).length === 0) {
        delete marks[episodeId];
    } else {
        marks[episodeId] = episode;
    }
    try {
        globalThis.localStorage?.setItem(MARKS_KEY, JSON.stringify(marks));
    } catch {
        // storage full or unavailable
    }
};

// TheIntroDB (skipdb.tv) answers browsers directly (CORS *).
const fromSkipDb = (data) => {
    const segments = data && data.segments ? data.segments : {};
    return TYPES.map((type) => {
        const item = segments[type];
        if (!item || item.match === 'out-of-range') return null;
        return { type, start: item.start_ms, end: item.end_ms, source: 'theintrodb', confidence: item.confidence ?? null };
    }).filter((segment) => segment !== null && validSegment(segment));
};

const skipDbUrl = ({ imdb, season, episode }, duration) => {
    const params = new URLSearchParams([['imdb_id', imdb], ['season', String(season)], ['episode', String(episode)]]);
    if (Number.isFinite(duration) && duration > 0) params.set('duration', String(Math.round(duration / 1000)));
    return `https://api.skipdb.tv/api/segments?${params.toString()}`;
};

// IntroDB (introdb.app) answers only its own site: the TV's server asks it.
const fromIntroDb = (data) => TYPES.map((type) => {
    const item = data && data[type];
    return item ? { type, start: item.start_ms, end: item.end_ms, source: 'introdb', confidence: item.confidence ?? null } : null;
}).filter((segment) => segment !== null && validSegment(segment));

// Which skip button applies at `time`: recap first, then intro.
// Returns { from, to, type } in the shape the player's intro logic uses.
const skipTarget = (segments, time) => {
    const recap = segments.find((segment) => segment.type === 'recap');
    const intro = segments.find((segment) => segment.type === 'intro');
    const candidate = recap && Number.isFinite(time) && time < recap.end ? recap : intro;
    if (!candidate) return null;
    // A recap followed directly by the intro: skip both at once.
    if (candidate === recap && intro && intro.start - recap.end < 5000 && intro.start >= recap.start) {
        return { from: recap.start, to: intro.end, type: 'intro' };
    }
    return { from: candidate.start, to: candidate.end, type: candidate.type };
};

const introOutroFromSegments = (segments, time) => {
    const intro = skipTarget(segments, time);
    const outro = segments.find((segment) => segment.type === 'outro');
    if (!intro && !outro) return null;
    return { intro, outro: outro ? outro.start : null };
};


// When to offer a button: inside a known segment, or the next episode from
// the credits on.
const offerAt = (segments, time, hasNext, dismissed = {}) => {
    if (!isFinite(time)) return null;
    const target = skipTarget(segments, time);
    if (target && !dismissed[target.type] && time >= target.from - 500 && time < target.to - 1500) return { kind: 'skip', target };
    const outro = segments.find((segment) => segment.type === 'outro');
    if (hasNext && outro && !dismissed.outro && time >= outro.start) return { kind: 'next' };
    return null;
};

module.exports = { parseEpisodeId, mergeSegments, localMarks, saveLocalMark, fromSkipDb, fromIntroDb, skipDbUrl, skipTarget, introOutroFromSegments, offerAt };
