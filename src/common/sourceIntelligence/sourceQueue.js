// Copyright (C) 2017-2026 Smart code 203358507

// The other sources of the episode/movie being played, in the order the list
// showed them. The player falls back to the next one when a source fails;
// the core resumes from the same position because the video id is the same.

const STORAGE_KEY = 'sources.queue';

const saveSourceQueue = (videoId, played, ordered) => {
    if (typeof videoId !== 'string') return;
    const position = ordered.findIndex((item) => item.href === played);
    const next = position === -1 ? ordered : ordered.slice(position + 1).concat(ordered.slice(0, position));
    try {
        globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify({
            videoId,
            sources: next.filter((item) => typeof item.href === 'string' && item.href.startsWith('#/player/')).slice(0, 15),
        }));
    } catch {
        // storage unavailable
    }
};

const loadSourceQueue = (videoId) => {
    try {
        const value = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) ?? 'null');
        return value && value.videoId === videoId && Array.isArray(value.sources) ? value.sources : [];
    } catch {
        return [];
    }
};

// Take the next source out of the queue (so a failing chain ends).
const takeNextSource = (videoId) => {
    const sources = loadSourceQueue(videoId);
    if (sources.length === 0) return null;
    try {
        globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify({ videoId, sources: sources.slice(1) }));
    } catch {
        // storage unavailable
    }
    return sources[0];
};

module.exports = { saveSourceQueue, loadSourceQueue, takeNextSource };
