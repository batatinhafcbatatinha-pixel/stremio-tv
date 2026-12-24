const { useEffect, useRef } = require('react');
const { streamMediaUrl } = require('../common/streamMediaUrl');
const { sampleSpeech } = require('./subtitleSync/audioReference');
const { companionSpeech } = require('./subtitleSync/companionSpeech');
const { createTvSpeech, tvHearsSpeech } = require('./subtitleSync/tvSpeech');
const { isTvServer } = require('../common/serverAddress');
const { ownUrl, readTvMedia } = require('../common/tvMedia');
const { evaluate, evaluateBeside } = require('./subtitleSync/auto');
const { findAnchor } = require('./subtitleSync/anchor');
const { parseSubtitles } = require('./subtitleSync/cues');
const { DEFAULTS } = require('./subtitleSync/consensus');

const { trackLanguage } = require('./subtitleMenu');
const { languageRank } = require('./subtitlePriority');

const language = (track) => trackLanguage(track);
// Shown per language at most, best timing first; more is noise in the menu.
const MAX_PER_LANGUAGE = 6;
// Addons may return hundreds of releases: bound the work per language.
const MAX_ATTEMPTS = 16;
// Stretches the TV hears before the first try (anchor.js).
const ANCHOR_WINDOWS = 2;
// Subtitles read before choosing where to listen; three outvote one out of time.
const ENOUGH_SUBTITLES = 3;
// Speech sampling that failed (torrent still starting) is tried again.
const SAMPLE_RETRIES = 3;
const SAMPLE_RETRY_MS = 30000;
// Lining subtitles up needs the speech of the video, which a torrent can take
// minutes to give (12 stretches spread over the file). Meanwhile, or when it
// never comes, the addon's own subtitles are shown as they are, at once,
// marked as not checked; the lined-up ones join them as they are ready.
const FALLBACK_MS = 0;
const FALLBACK_PER_LANGUAGE = 3;
const UNVERIFIED_PREFIX = 'UNVERIFIED_';

const readText = async (track, signal, blocked) => {
    if (typeof track.content === 'string') return track.content;
    for (const url of [track.url, track.fallbackUrl]) {
        if (!url || signal.aborted) continue;
        try {
            const origin = new URL(url, location.href).origin;
            if (blocked.get(origin) > Date.now()) continue;
            const timeout = typeof AbortSignal !== 'undefined' && AbortSignal.any && AbortSignal.timeout;
            const requestSignal = timeout ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : signal;
            const response = await fetch(url, { signal: requestSignal });
            if (response.status === 429) {
                const seconds = Number(response.headers?.get('Retry-After')) || 60;
                blocked.set(origin, Date.now() + Math.max(1, seconds) * 1000);
            }
            if (response.ok) return await response.text();
        } catch {
            // A failed mirror should not exclude the remaining candidates.
        }
    }
    return '';
};

// One sampler per playback. Every candidate is lined up against the speech
// of the video and those that fit are shown, already moved into place:
// nobody has to touch the delay. Live streams cannot be sampled and keep
// one unverified subtitle per language. A language with nothing lined up
// (no speech yet, or none of its subtitles fit) gets a few as they are.
const useAutoSubtitles = ({ stream, serverUrl, companionUrl, duration, positionMs, buffering, deferAudio, cachedTrack, preferredLanguage, secondaryLanguage,
    requestedLanguage, embeddedTracks, tracks, streamTracks, addTracks, active, unverifiedLabel = 'unverified' }) => {
    const playback = useRef({});
    playback.current = { positionMs, buffering, deferAudio };
    const torrent = Boolean(stream?.infoHash);
    const mediaUrl = streamMediaUrl(stream, serverUrl);
    const seconds = Number.isFinite(duration) && duration > 0 ? Math.round(duration / 1000) : 0;
    const durationRef = useRef(duration);
    durationRef.current = duration;
    const add = useRef(addTracks);
    add.current = addTracks;
    const queue = useRef(() => undefined);
    const selection = useRef({});
    selection.current = { requestedLanguage, embeddedTracks };
    useEffect(() => {
        if (!active) return undefined;
        const controller = typeof AbortController === 'function' ? new AbortController() :
            { signal: { aborted: false }, abort() { this.signal.aborted = true; } };
        const { signal } = controller;
        const live = seconds < 90;
        const seen = new Set();
        const contents = new Set();
        const shown = new Map(); // language -> subtitles published
        const attempts = new Map();
        const blocked = new Map();
        let selected = null;
        const preferred = track => language(track) === selected;
        const chooseLanguage = () => {
            const { requestedLanguage: requested, embeddedTracks: embedded } = selection.current;
            if (requested) return requested === 'off' ? null : requested;
            // An explicit language selection above always wins. When
            // resuming the exact file, reuse the verified preferred track.
            if (cachedTrack && /^(CACHED_)*AUTOSYNC_/.test(cachedTrack.id) &&
                languageRank(cachedTrack, preferredLanguage, secondaryLanguage) === 2) return null;
            const available = candidates.concat(embedded || []);
            for (const rank of [2, 1]) {
                const match = available.find(track => languageRank(track, preferredLanguage, secondaryLanguage) === rank);
                if (match) return language(match);
            }
            return null;
        };
        const texts = new Map();
        let nextPosition = 0;
        const pending = [];
        const candidates = [];
        const unverified = new Map(); // language -> unverified subtitles published
        let fallbackOpen = false;
        let timer;
        let sample;
        let sampleTries = 0;
        let running = false;
        // Torrents on the TV's own server: the TV finds the speech itself.
        let tvReader = null;
        let heard = []; // the subtitles compared with what it hears
        let anchor = null; // kept: another language needs no more listening
        let tvListens = isTvServer(serverUrl) && tvHearsSpeech() && readTvMedia('subtitles');
        const listen = async () => {
            if (!tvReader) {
                // The subtitles say where there is dialogue to listen to: the
                // first few that come, not the slowest addon's. The others
                // still count when the sound is compared.
                heard = [];
                const mine = heard;
                const useful = [];
                let enough;
                const subtitles = new Promise((resolve) => { enough = resolve; });
                Promise.all(pending.slice(0, 6).map(async (track) => {
                    const key = track.url || track.id;
                    try {
                        const text = texts.get(key) || await readText(track, signal, blocked);
                        if (text) texts.set(key, text);
                        const cues = text ? parseSubtitles(text) : [];
                        if (cues.length >= 10) mine.push(cues);
                        // Signs and songs only: they say nothing about the dialogue.
                        if (cues.length >= 200) useful.push(cues);
                        if (useful.length >= ENOUGH_SUBTITLES) enough(useful.slice());
                    } catch {
                        // Ignore malformed captions.
                    }
                })).then(() => enough(useful.slice()));
                tvReader = createTvSpeech({ mediaUrl: ownUrl(mediaUrl), durationMs: durationRef.current, positionMs: playback.current.positionMs || 0, subtitles });
            }
            const before = tvReader.sample().windows.length;
            const count = await tvReader.gather(before ? before + 1 : ANCHOR_WINDOWS);
            if (count > before && count >= ANCHOR_WINDOWS) return tvReader.sample();
            // Sound this TV cannot decode will not change; the rest may.
            if (/no audio|no voice model/.test(tvReader.error() || '')) tvListens = false;
            tvReader.stop();
            tvReader = null;
            return null;
        };

        const schedule = (ms) => {
            if (!timer && !signal.aborted) timer = setTimeout(run, ms);
        };

        const priority = (track) => String(track.id).startsWith('HUMAN_EXACT_') ? 2 :
            String(track.id).startsWith('HUMAN_') ? 1 : 0;

        // The addon's order (best match first), people-made ones ahead, for
        // each language that has nothing lined up yet.
        const showUnverified = () => {
            if (!fallbackOpen || signal.aborted) return;
            const output = [];
            candidates.slice().sort((a, b) => priority(b) - priority(a)).forEach((track) => {
                const lang = language(track);
                const count = unverified.get(lang) || 0;
                if ((shown.get(lang) || 0) > 0 || count >= FALLBACK_PER_LANGUAGE || track.unverifiedShown) return;
                track.unverifiedShown = true;
                unverified.set(lang, count + 1);
                const { unverifiedShown, ...rest } = track;
                output.push({ ...rest, id: UNVERIFIED_PREFIX + track.id, exclusive: true, embedded: false,
                    label: `${track.label || track.lang} · ${unverifiedLabel}` });
            });
            if (output.length) add.current(output);
        };
        const openFallback = () => {
            fallbackOpen = true;
            showUnverified();
        };
        const canSample = !live && Boolean(mediaUrl && serverUrl);
        const fallbackTimer = live ? null : setTimeout(openFallback, canSample ? FALLBACK_MS : 0);

        const run = async () => {
            if (running || signal.aborted) return;
            timer = null;
            if (!pending.length) return;
            if (canSample && torrent && !sample && playback.current.deferAudio) {
                schedule(750);
                return;
            }
            // Not for the TV's own listening: it reads what the player is waiting for.
            const listening = tvListens && playback.current.positionMs > 0;
            if (canSample && torrent && playback.current.buffering && !listening) {
                schedule(3000);
                return;
            }
            running = true;
            if (canSample && !sample) {
                sampleTries += 1;
                if (tvListens) sample = await listen();
                // Speech found by Subgen on the PC when it runs; else by loudness.
                if (!sample && !signal.aborted) sample = await companionSpeech({ companionUrl, mediaUrl, durationMs: durationRef.current,
                    positionMs: Math.max(nextPosition, playback.current.positionMs || 0), signal });
                if (sample === null && !signal.aborted && (!torrent || !companionUrl || sampleTries === SAMPLE_RETRIES)) {
                    sample = await sampleSpeech({ mediaUrl, streamingServerUrl: serverUrl, durationMs: durationRef.current,
                        signal, windowCount: torrent ? 5 : 12, windowMs: 30000 })
                        .then(({ windows, durationMs }) => ({ windows, durationMs }))
                        .catch(() => null);
                }
            }
            if (signal.aborted) return;
            if (!live && (!sample || sample.windows.length < (tvReader || anchor ? ANCHOR_WINDOWS : DEFAULTS.minVotes))) {
                sample = null;
                // Keep them for another try; meanwhile they show as they are.
                running = false;
                if (canSample && sampleTries < SAMPLE_RETRIES) schedule(SAMPLE_RETRY_MS);
                else openFallback();
                return;
            }
            pending.sort((a, b) => priority(b) - priority(a));
            const accepted = [];
            // The TV listens to little: the first subtitle sure of its place
            // lines the others up.
            if (tvReader && !live) anchor = findAnchor(heard, sample.windows, sample.durationMs) || anchor;
            const checkTrack = async (track) => {
                const lang = language(track);
                if ((shown.get(lang) || 0) >= MAX_PER_LANGUAGE) return;
                if (live) {
                    if (!shown.has(lang)) {
                        shown.set(lang, 1);
                        accepted.push({ track, score: 0 });
                    }
                    return;
                }
                const count = attempts.get(lang) || 0;
                if (!priority(track)) {
                    if (count >= MAX_ATTEMPTS) return;
                    attempts.set(lang, count + 1);
                }
                try {
                    const key = track.url || track.id;
                    const text = texts.get(key) || await readText(track, signal, blocked);
                    if (preferred(track) && text && texts.size < MAX_ATTEMPTS) texts.set(key, text);
                    if (signal.aborted || !preferred(track)) return;
                    const result = text && ((anchor && evaluateBeside(text, anchor, sample.durationMs)) || evaluate(text, sample));
                    // Mirrors of one file end up identical once in place.
                    if (result && !contents.has(`${lang}\n${result.content}`)) {
                        contents.add(`${lang}\n${result.content}`);
                        accepted.push({ track, ...result });
                    }
                } catch {
                    // Ignore malformed captions.
                }
                await new Promise((resolve) => setTimeout(resolve, 0));
            };
            const worker = async () => {
                while (pending.length && !signal.aborted) await checkTrack(pending.shift());
            };
            await Promise.all([worker(), worker(), worker()]);
            running = false;
            if (signal.aborted) return;
            const output = [];
            accepted.sort((a, b) => b.score - a.score).forEach(({ track, content }) => {
                const lang = language(track);
                if (content === undefined) {
                    output.push({ ...track, exclusive: true, embedded: false });
                    return;
                }
                if ((shown.get(lang) || 0) >= MAX_PER_LANGUAGE) return;
                shown.set(lang, (shown.get(lang) || 0) + 1);
                output.push({ id: 'AUTOSYNC_' + track.id, lang: track.lang, origin: track.origin || 'ADDON',
                    provider: track.provider, release: track.release,
                    content, exclusive: true, embedded: false, label: (track.label || track.lang) + ' · sync' });
            });
            if (output.length) add.current(output);
            // Nothing fits yet: one more stretch, and all of them again.
            if (tvReader && selected) {
                const unheard = !tvReader.ended() || tvReader.sample().windows.length > sample.windows.length;
                if (!shown.has(selected) && unheard) {
                    sample = null;
                    sampleTries = 0;
                    attempts.clear();
                    pending.push(...candidates.filter(preferred));
                    schedule(0);
                    return;
                }
                tvReader.stop();
                tvReader = null;
            }
            // A match in another language doesn't help the viewer. Try the
            // next stretch of dialogue without downloading all tracks again.
            if (torrent && companionUrl && !live && selected && sampleTries < SAMPLE_RETRIES && !shown.has(selected)) {
                const retry = candidates.filter(preferred);
                if (retry.length) {
                    nextPosition = Math.max(...sample.windows.map(w => w.start)) + 60000;
                    if (nextPosition < durationRef.current) {
                        sample = null;
                        attempts.clear();
                        pending.push(...retry);
                        schedule(SAMPLE_RETRY_MS);
                        return;
                    }
                }
            }
            if (pending.length) schedule(350);
            // Everything checked: languages where nothing fit show a few as they are.
            else if (!live) openFallback();
        };

        queue.current = (batch) => {
            for (const track of batch) {
                const key = track.url || track.id;
                if (seen.has(key)) continue;
                seen.add(key);
                const candidate = { ...track };
                candidates.push(candidate);
                if (preferred(candidate)) pending.push(candidate);
            }
            const next = chooseLanguage();
            if (next !== selected) {
                selected = next;
                pending.length = 0;
                clearTimeout(timer);
                timer = null;
                if (selected && !shown.has(selected)) {
                    attempts.delete(selected);
                    pending.push(...candidates.filter(preferred));
                }
            }
            showUnverified();
            // Without a duration yet (a torrent still starting) this may be a
            // film: the duration restarts the work verified; only a stream that
            // never gets one is treated as live.
            if (pending.length && !running) schedule(seconds ? 350 : 60000);
        };
        return () => {
            clearTimeout(timer);
            clearTimeout(fallbackTimer);
            controller.abort();
            if (tvReader) tvReader.stop();
            queue.current = () => undefined;
        };
    }, [active, mediaUrl, serverUrl, companionUrl, seconds, unverifiedLabel, torrent, preferredLanguage, secondaryLanguage, cachedTrack]);

    useEffect(() => {
        if (Array.isArray(streamTracks)) queue.current(streamTracks);
        if (Array.isArray(tracks)) queue.current(tracks);
        queue.current([]);
    }, [active, mediaUrl, serverUrl, companionUrl, seconds, tracks, streamTracks, unverifiedLabel, torrent,
        preferredLanguage, secondaryLanguage, requestedLanguage, embeddedTracks, cachedTrack]);
    return (batch) => queue.current(batch);
};

module.exports = useAutoSubtitles;
module.exports.UNVERIFIED_PREFIX = UNVERIFIED_PREFIX;
