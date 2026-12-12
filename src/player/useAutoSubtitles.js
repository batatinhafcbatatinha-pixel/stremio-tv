const { useEffect, useRef } = require('react');
const { streamMediaUrl } = require('../common/streamMediaUrl');
const { sampleSpeech } = require('./subtitleSync/audioReference');
const { referenceFromSpeech } = require('./subtitleSync/align');
const { evaluate } = require('./subtitleSync/auto');

const language = (track) => {
    const code = String(track.lang || '').toLowerCase();
    if (/^(pt([_-]?(br|pt))?|por|pob|bra|pb)$/.test(code)) return 'por';
    return code === 'en' ? 'eng' : code;
};

const readText = async (track, signal) => {
    if (typeof track.content === 'string') return track.content;
    for (const url of [track.url, track.fallbackUrl]) {
        if (!url || signal.aborted) continue;
        try {
            const timeout = typeof AbortSignal !== 'undefined' && AbortSignal.any && AbortSignal.timeout;
            const requestSignal = timeout ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : signal;
            const response = await fetch(url, { signal: requestSignal });
            if (response.ok) return await response.text();
        } catch {
            // A failed mirror should not exclude the remaining candidates.
        }
    }
    return '';
};

// One sampler per playback. Queue late addon and Subgen results, never expose
// the uncorrected source alongside its replacement.
const useAutoSubtitles = ({ stream, serverUrl, duration, tracks, streamTracks, addTracks, active }) => {
    const mediaUrl = streamMediaUrl(stream, serverUrl);
    const seconds = Number.isFinite(duration) && duration > 0 ? Math.round(duration / 1000) : 0;
    const durationRef = useRef(duration);
    durationRef.current = duration;
    const add = useRef(addTracks);
    add.current = addTracks;
    const queue = useRef(() => undefined);
    useEffect(() => {
        if (!active) return undefined;
        const controller = typeof AbortController === 'function' ? new AbortController() :
            { signal: { aborted: false }, abort() { this.signal.aborted = true; } };
        const { signal } = controller;
        const seen = new Set();
        const published = new Set();
        const pending = [];
        let timer;
        let sample;
        let running = false;

        const run = async () => {
            if (running || signal.aborted) return;
            timer = null;
            running = true;
            if (sample === undefined && mediaUrl && serverUrl && seconds >= 90) {
                sample = await sampleSpeech({ mediaUrl, streamingServerUrl: serverUrl, durationMs: durationRef.current,
                    signal, windowCount: 4, windowMs: 40000 })
                    .then(({ windows, durationMs }) => ({ windows, durationMs, reference: referenceFromSpeech(windows, { durationMs }) }))
                    .catch(() => null);
            }
            if (signal.aborted) return;
            const best = new Map();
            const attempts = new Map();
            const priority = (track) => String(track.id).startsWith('HUMAN_EXACT_') ? 2 :
                String(track.id).startsWith('HUMAN_') ? 1 : 0;
            pending.sort((a, b) => priority(b) - priority(a));
            const checkTrack = async (track) => {
                const lang = language(track);
                if (published.has(lang)) return;
                if (!sample) {
                    // Live streams and servers without FFmpeg retain a fallback.
                    if (!best.has(lang)) best.set(lang, { track });
                    return;
                }
                // Bound the work for addons returning hundreds of releases.
                const count = attempts.get(lang) || 0;
                if (!priority(track)) {
                    if (count >= 8) return;
                    attempts.set(lang, count + 1);
                }
                try {
                    const text = await readText(track, signal);
                    if (signal.aborted) return;
                    const result = text && evaluate(text, sample);
                    if (result && (!best.has(lang) || result.score > best.get(lang).score)) {
                        best.set(lang, { track, ...result });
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
            if (signal.aborted || !best.size) return;
            const output = [];
            best.forEach(({ track, content }, lang) => {
                published.add(lang);
                if (!content) {
                    output.push({ ...track, exclusive: true, embedded: false });
                    return;
                }
                output.push({ id: 'AUTOSYNC_' + track.id, lang: track.lang, origin: track.origin || 'ADDON',
                    content, exclusive: true, embedded: false, label: (track.label || track.lang) + ' · sync' });
            });
            add.current(output);
        };

        queue.current = (batch) => {
            for (const track of batch) {
                const key = language(track) + '|' + (track.url || track.id);
                if (seen.has(key) || published.has(language(track))) continue;
                seen.add(key);
                pending.push(track);
            }
            if (pending.length && !running && !timer) {
                timer = setTimeout(run, seconds ? 350 : 6500);
            }
        };
        return () => {
            clearTimeout(timer);
            controller.abort();
            queue.current = () => undefined;
        };
    }, [active, mediaUrl, serverUrl, seconds]);

    useEffect(() => {
        if (Array.isArray(streamTracks)) queue.current(streamTracks);
        if (Array.isArray(tracks)) queue.current(tracks);
    }, [active, mediaUrl, serverUrl, seconds, tracks, streamTracks]);
    return (batch) => queue.current(batch);
};

module.exports = useAutoSubtitles;
