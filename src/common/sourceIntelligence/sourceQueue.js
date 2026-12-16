// Copyright (C) 2017-2026 Smart code 203358507

// The other sources of the episode/movie being played, in the order the list
// showed them. The player falls back to the next one when a source fails;
// the core resumes from the same position because the video id is the same.

const STORAGE_KEY = 'sources.queue';

// `ordered` items: { href, label, languages? } (languages as analyze.js finds them).
const saveSourceQueue = (videoId, played, ordered) => {
    if (typeof videoId !== 'string') return;
    const position = ordered.findIndex((item) => item.href === played);
    const next = position === -1 ? ordered : ordered.slice(position + 1).concat(ordered.slice(0, position));
    // The languages of the chosen source (a dub): the fallback keeps them.
    const wanted = position === -1 ? [] : (ordered[position].languages ?? []).filter((language) => !language.startsWith('subs'));
    try {
        globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify({
            videoId,
            wanted,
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

const loadWanted = (videoId) => {
    try {
        const value = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) ?? 'null');
        return value && value.videoId === videoId && Array.isArray(value.wanted) ? value.wanted : [];
    } catch {
        return [];
    }
};

// Take the next source out of the queue (so a failing chain ends): the next
// one in the language of the chosen source (the dub) when there is one.
// `keptLanguage` is false when the language could not be kept.
const takeNextSource = (videoId) => {
    const sources = loadSourceQueue(videoId);
    if (sources.length === 0) return null;
    const wanted = loadWanted(videoId);
    const speaks = (source) => wanted.length === 0 || (source.languages ?? []).some((language) => wanted.includes(language));
    const index = Math.max(0, sources.findIndex(speaks));
    const next = sources[index];
    try {
        globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify({ videoId, wanted, sources: sources.filter((_, position) => position !== index) }));
    } catch {
        // storage unavailable
    }
    return { ...next, keptLanguage: speaks(next) };
};

// Whether a failing source hands over to the next one by itself (on by
// default). Off, the player only says the source failed.
const AUTO_FALLBACK_KEY = 'player.autoFallback';
const readAutoFallback = () => {
    try {
        return globalThis.localStorage?.getItem(AUTO_FALLBACK_KEY) !== '0';
    } catch {
        return true;
    }
};
const saveAutoFallback = (enabled) => {
    try {
        globalThis.localStorage?.setItem(AUTO_FALLBACK_KEY, enabled ? '1' : '0');
    } catch {
        // storage unavailable
    }
};

module.exports = { saveSourceQueue, loadSourceQueue, takeNextSource, readAutoFallback, saveAutoFallback };
