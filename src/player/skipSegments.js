// Skip segments (recap, intro, credits) of an episode, times in ms. From
// marks made on this TV, then TheIntroDB (api.skipdb.tv answers any origin).
// The same rules as the web fork's player (stremio-web skipSegments).

const MARKS_KEY = 'skip.marks';
const EPISODE_ID = /^(tt\d+):(\d+):(\d+)$/;
const TYPES = ['recap', 'intro', 'outro'];

export const parseEpisodeId = (id) => {
    const match = EPISODE_ID.exec(typeof id === 'string' ? id : '');
    return match ? { imdb: match[1], season: parseInt(match[2], 10), episode: parseInt(match[3], 10) } : null;
};

const validSegment = (segment) => segment !== null && typeof segment === 'object' &&
    TYPES.indexOf(segment.type) !== -1 && isFinite(segment.start) && isFinite(segment.end) && segment.end > segment.start;

// One segment per type; earlier lists win.
export const mergeSegments = (...lists) => {
    const byType = {};
    lists.forEach((list) => (Array.isArray(list) ? list : []).filter(validSegment).forEach((segment) => {
        if (!byType[segment.type]) byType[segment.type] = segment;
    }));
    return Object.keys(byType).map((type) => byType[type]).sort((a, b) => a.start - b.start);
};

const storage = () => {
    try {
        return window.localStorage;
    } catch (error) {
        return null;
    }
};

const loadMarks = () => {
    try {
        const value = JSON.parse((storage() && storage().getItem(MARKS_KEY)) || '{}');
        return value !== null && typeof value === 'object' ? value : {};
    } catch (error) {
        return {};
    }
};

export const localMarks = (episodeId) => {
    const marks = loadMarks()[episodeId];
    return marks ? Object.keys(marks).map((type) => ({ type, start: marks[type].start, end: marks[type].end, source: 'manual' })).filter(validSegment) : [];
};

export const saveLocalMark = (episodeId, type, start, end) => {
    const marks = loadMarks();
    const episode = { ...(marks[episodeId] || {}) };
    if (start === null || end === null) delete episode[type];
    else episode[type] = { start: Math.round(start), end: Math.round(end) };
    if (Object.keys(episode).length === 0) delete marks[episodeId];
    else marks[episodeId] = episode;
    try {
        storage().setItem(MARKS_KEY, JSON.stringify(marks));
    } catch (error) {
        // storage full or unavailable
    }
};

export const fromSkipDb = (data) => {
    const segments = data && data.segments ? data.segments : {};
    return TYPES.map((type) => {
        const item = segments[type];
        if (!item || item.match === 'out-of-range') return null;
        return { type, start: item.start_ms, end: item.end_ms, source: 'theintrodb' };
    }).filter((segment) => segment !== null && validSegment(segment));
};

export const skipDbUrl = ({ imdb, season, episode }, duration) => {
    const params = [`imdb_id=${imdb}`, `season=${season}`, `episode=${episode}`];
    if (isFinite(duration) && duration > 0) params.push(`duration=${Math.round(duration / 1000)}`);
    return `https://api.skipdb.tv/api/segments?${params.join('&')}`;
};

// The skip that applies at `time`: { from, to, type }, a recap first, a
// recap followed by the intro skipped at once.
export const skipTarget = (segments, time) => {
    const recap = segments.find((segment) => segment.type === 'recap');
    const intro = segments.find((segment) => segment.type === 'intro');
    const candidate = recap && isFinite(time) && time < recap.end ? recap : intro;
    if (!candidate) return null;
    if (candidate === recap && intro && intro.start - recap.end < 5000 && intro.start >= recap.start) {
        return { from: recap.start, to: intro.end, type: 'intro' };
    }
    return { from: candidate.start, to: candidate.end, type: candidate.type };
};

// What the player offers at `time`: 'skip' (with its target), 'next' (in the
// credits, when there is a next episode) or null.
export const offerAt = (segments, time, hasNext, dismissed = {}) => {
    if (!isFinite(time)) return null;
    const target = skipTarget(segments, time);
    if (target && !dismissed[target.type] && time >= target.from - 500 && time < target.to - 1500) return { kind: 'skip', target };
    const outro = segments.find((segment) => segment.type === 'outro');
    if (hasNext && outro && !dismissed.outro && time >= outro.start) return { kind: 'next' };
    return null;
};
