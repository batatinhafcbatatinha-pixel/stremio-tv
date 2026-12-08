// Automatic sync of the selected addon subtitle (the web fork's algorithm,
// subtitleSync/*): against the audio of the file, read through the streaming
// server's converter (needs ffmpeg: the PC's server, not the one inside LG
// TVs), or against another subtitle in sync with the file. A constant offset
// becomes the subtitle delay; anything else (frame rate, cuts) a corrected
// copy of the track, given to the player as text.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseSubtitles, toVtt } from './subtitleSync/cues';
import { referenceFromCues, referenceFromSpeech, alignCues, applyAlignment, constantDelay } from './subtitleSync/align';
import { sampleSpeech } from './subtitleSync/audioReference';

export const AUDIO = 'audio';
const MIN_CUES = 10;
const MIN_CONFIDENCE = 0.25;
const MIN_MATCH = 0.5;

const isHttpUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);

// The address the server's ffmpeg can read the media from.
export const streamMediaUrl = (stream, serverUrl) => {
    if (!stream || (stream.behaviorHints && stream.behaviorHints.proxyHeaders)) return null;
    const streaming = stream.deepLinks && stream.deepLinks.externalPlayer ? stream.deepLinks.externalPlayer.streaming : null;
    if (isHttpUrl(streaming)) return streaming;
    if (isHttpUrl(serverUrl) && typeof stream.infoHash === 'string' && /^[0-9a-f]{40}$/i.test(stream.infoHash)) {
        const fileIdx = typeof stream.fileIdx === 'number' && stream.fileIdx >= 0 ? stream.fileIdx : -1;
        return `${serverUrl.replace(/\/+$/, '')}/${stream.infoHash.toLowerCase()}/${fileIdx}`;
    }
    return typeof stream.ytId !== 'string' && isHttpUrl(stream.url) ? stream.url : null;
};

const loadText = (track, signal) => {
    if (typeof track.content === 'string') return Promise.resolve(track.content);
    const urls = [track.url, track.fallbackUrl].filter((url, index, all) => typeof url === 'string' && all.indexOf(url) === index);
    const attempt = (index, lastError) => {
        if (index >= urls.length) return Promise.reject(lastError || new Error('no url'));
        return fetch(urls[index], { signal })
            .then((response) => (response.ok ? response.text() : Promise.reject(new Error(`subtitle ${response.status}`))))
            .catch((error) => (signal.aborted ? Promise.reject(error) : attempt(index + 1, error)));
    };
    return attempt(0, null);
};

const loadCues = (track, signal) => loadText(track, signal).then((text) => {
    const cues = parseSubtitles(text);
    if (cues.length < MIN_CUES) throw new Error('SYNC_EMPTY');
    return cues;
});

const useSubtitleSync = ({ stream, serverUrl, durationMs, tracks, selectedId, addTracks, selectTrack, setDelay }) => {
    const [status, setStatus] = useState('idle'); // idle | running | done | failed
    const [progress, setProgress] = useState(0);
    const [result, setResult] = useState(null); // { kind: 'delay'|'rewritten'|'unchanged', delay } or { error }
    const [reference, setReference] = useState(AUDIO);
    const controller = useRef(null);
    const count = useRef(0);

    const mediaUrl = useMemo(() => streamMediaUrl(stream, serverUrl), [stream && stream.url, stream && stream.infoHash, serverUrl]);
    // Reading the audio needs ffmpeg on the server: the one inside LG TVs has
    // none and says so ("no ffmpeg found") when asked for a frame.
    const [hasFfmpeg, setHasFfmpeg] = useState(null);
    useEffect(() => {
        setHasFfmpeg(null);
        if (!isHttpUrl(serverUrl)) return undefined;
        let cancelled = false;
        fetch(`${serverUrl.replace(/\/+$/, '')}/thumb.jpg?from=${encodeURIComponent('http://127.0.0.1:1/none')}&at=1`)
            .then((response) => response.text())
            .then((text) => !cancelled && setHasFfmpeg(!/no ffmpeg/i.test(text)))
            .catch(() => !cancelled && setHasFfmpeg(true));
        return () => {
            cancelled = true;
        };
    }, [serverUrl]);
    const selected = tracks.find((track) => track.id === selectedId) || null;
    const references = useMemo(() => (mediaUrl && serverUrl && hasFfmpeg !== false ? [{ id: AUDIO, label: null }] : [])
        .concat(tracks.filter((track) => track.id !== selectedId).map((track) => ({ id: track.id, label: `${track.lang} · ${track.label || track.origin}` }))), [mediaUrl, serverUrl, hasFfmpeg, tracks, selectedId]);
    const current = references.some((option) => option.id === reference) ? reference : references.length > 0 ? references[0].id : null;
    const currentLabel = (references.find((option) => option.id === current) || {}).label || null;

    const cycleReference = useCallback(() => {
        if (references.length === 0) return;
        const index = references.findIndex((option) => option.id === current);
        setReference(references[(index + 1) % references.length].id);
    }, [references, current]);

    const cancel = () => {
        if (controller.current) controller.current.abort();
        controller.current = null;
    };
    // A new video (the core hands a new stream object on every update, so
    // compare what it points to).
    const streamKey = stream ? `${stream.infoHash || ''}/${stream.fileIdx ?? ''}/${stream.url || ''}` : '';
    useEffect(() => {
        cancel();
        setStatus('idle');
        setResult(null);
    }, [streamKey]);
    useEffect(() => () => cancel(), []);

    const run = useCallback(() => {
        if (selected === null || current === null || status === 'running') return;
        cancel();
        const abort = typeof AbortController === 'function' ? new AbortController() : { signal: { aborted: false }, abort() { this.signal.aborted = true; } };
        controller.current = abort;
        setStatus('running');
        setProgress(0);
        setResult(null);
        const referenceTrack = tracks.find((track) => track.id === current);
        loadCues(selected, abort.signal)
            .then((cues) => {
                const reference = current === AUDIO ?
                    sampleSpeech({ streamingServerUrl: serverUrl, mediaUrl, durationMs, signal: abort.signal, onProgress: (value) => setProgress(Math.round(value * 90)) })
                        .then((sample) => {
                            if (sample.windows.length === 0) throw new Error('SYNC_AUDIO');
                            return referenceFromSpeech(sample.windows, { durationMs: sample.durationMs });
                        })
                    :
                    loadCues(referenceTrack, abort.signal).then((other) => referenceFromCues(other, { durationMs }));
                return reference.then((value) => ({ cues, reference: value }));
            })
            .then(({ cues, reference }) => {
                if (abort.signal.aborted) return;
                const alignment = alignCues(reference, cues);
                if (alignment === null || alignment.confidence < MIN_CONFIDENCE || alignment.match < MIN_MATCH) throw new Error('SYNC_UNSURE');
                const delay = constantDelay(alignment);
                if (delay !== null) {
                    setDelay(delay);
                    setResult({ kind: Math.abs(delay) < 100 ? 'unchanged' : 'delay', delay });
                } else {
                    count.current += 1;
                    const base = (selected.label || selected.lang).replace(/ · sync( \d+)?$/, '');
                    const track = {
                        id: `SUBSYNC_${count.current}_${selected.id}`,
                        lang: selected.lang,
                        label: `${base} · sync${count.current > 1 ? ` ${count.current}` : ''}`,
                        origin: selected.origin || 'SUBSYNC',
                        content: toVtt(applyAlignment(cues, alignment)),
                        embedded: false,
                        exclusive: true,
                    };
                    addTracks([track]);
                    setDelay(0);
                    selectTrack(track.id);
                    setResult({ kind: 'rewritten', delay: null });
                }
                setProgress(100);
                setStatus('done');
            })
            .catch((error) => {
                if (abort.signal.aborted) return;
                console.warn('Subtitle sync failed', error);
                setResult({ error: /^SYNC_/.test(error && error.message) ? error.message : 'SYNC_FAILED' });
                setStatus('failed');
            });
    }, [selected, current, status, tracks, serverUrl, mediaUrl, durationMs]);

    return { available: selected !== null && current !== null, status, progress, result, reference: current, referenceLabel: currentLabel, cycleReference, run };
};

export default useSubtitleSync;
