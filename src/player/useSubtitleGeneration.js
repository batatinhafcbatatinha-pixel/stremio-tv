// AI subtitles from the local service (stremio-subgen: Whisper and a local
// model, on the PC): "Gerar legenda com IA" in the subtitles menu. Port of
// the web fork's hook; the TV only asks and polls, nothing runs here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { companionServiceUrl } from '../common/companion';
import { streamMediaUrl } from '../common/streamMediaUrl';

const POLL_MS = 3000;

// Stremio subtitle languages are ISO 639-2.
const TO_STREMIO_LANG = { 'en': 'eng', 'pt-BR': 'por', 'pt': 'por', 'es': 'spa', 'fr': 'fre', 'de': 'ger', 'it': 'ita', 'ja': 'jpn' };
const FROM_STREMIO_LANG = { 'por': 'pt-BR', 'pob': 'pt-BR', 'pt': 'pt-BR', 'pt-BR': 'pt-BR', 'pt-PT': 'pt-BR', 'pt-pt': 'pt-BR', 'eng': 'en', 'en': 'en', 'en-US': 'en', 'spa': 'es', 'es': 'es', 'es-ES': 'es' };

// The subtitle language first (it gets selected), then the interface one.
export const targetsFor = (subtitlesLanguage, interfaceLanguage) => {
    const targets = [subtitlesLanguage, interfaceLanguage]
        .map((language) => FROM_STREMIO_LANG[language || ''])
        .filter((language) => typeof language === 'string');
    return targets.length > 0 ? targets.filter((language, index) => targets.indexOf(language) === index) : ['pt-BR'];
};

// Stable identity of the media, so each file is processed once.
export const mediaKey = (stream, stremioId, mediaUrl) => {
    if (!stream) return null;
    if (typeof stream.infoHash === 'string') {
        return `bt:${stream.infoHash.toLowerCase()}:${typeof stream.fileIdx === 'number' ? stream.fileIdx : -1}`;
    }
    const filename = stream.behaviorHints && stream.behaviorHints.filename;
    if (typeof filename === 'string' && filename.length > 0) return `file:${stremioId || ''}:${filename}`;
    return mediaUrl !== null ? `url:${mediaUrl.split('?')[0]}` : null;
};

const useSubtitleGeneration = ({ stream, serverUrl, stremioId, subtitlesLanguage, interfaceLanguage, addExtraSubtitlesTracks, onTrackSelected }) => {
    const serviceUrl = useMemo(() => companionServiceUrl(serverUrl), [serverUrl]);
    const mediaUrl = useMemo(() => streamMediaUrl(stream, serverUrl), [stream, serverUrl]);
    const key = useMemo(() => mediaKey(stream, stremioId, mediaUrl), [stream, stremioId, mediaUrl]);
    const targets = useMemo(() => targetsFor(subtitlesLanguage, interfaceLanguage), [subtitlesLanguage, interfaceLanguage]);
    const target = targets[0];

    const [serviceAvailable, setServiceAvailable] = useState(false);
    const [job, setJob] = useState(null);
    const [requestError, setRequestError] = useState(null);
    const addedRef = useRef(new Set());
    const selectOnArrivalRef = useRef(false);
    const pollRef = useRef(null);
    // The player's functions change on every render.
    const callbacks = useRef({ addExtraSubtitlesTracks, onTrackSelected });
    callbacks.current = { addExtraSubtitlesTracks, onTrackSelected };
    const targetRef = useRef(target);
    targetRef.current = target;

    const addTracks = useCallback((current) => {
        const added = [];
        (current.subtitles || []).forEach((subtitle) => {
            const id = `SUBGEN_${current.id}_${subtitle.lang}`;
            if (addedRef.current.has(id)) return;
            addedRef.current.add(id);
            added.push({ id, lang: TO_STREMIO_LANG[subtitle.lang] || subtitle.lang, label: `IA · ${subtitle.label}`, origin: 'Legendas IA', url: subtitle.url, embedded: false });
        });
        if (added.length === 0) return;
        callbacks.current.addExtraSubtitlesTracks(added);
        const preferred = added.find((track) => track.id.endsWith(`_${targetRef.current}`));
        if (preferred && selectOnArrivalRef.current) {
            selectOnArrivalRef.current = false;
            callbacks.current.onTrackSelected(preferred);
        }
    }, []);

    const stopPolling = useCallback(() => {
        if (pollRef.current !== null) {
            clearTimeout(pollRef.current);
            pollRef.current = null;
        }
    }, []);

    const poll = useCallback((jobId) => {
        stopPolling();
        pollRef.current = setTimeout(() => {
            fetch(`${serviceUrl}/jobs/${jobId}`)
                .then((response) => response.json())
                .then((current) => {
                    setJob(current);
                    addTracks(current);
                    if (current.status === 'queued' || current.status === 'running') poll(jobId);
                })
                .catch(() => poll(jobId));
        }, POLL_MS);
    }, [serviceUrl, addTracks, stopPolling]);

    // New stream: is the service there, and was this file already processed?
    useEffect(() => {
        stopPolling();
        setJob(null);
        setRequestError(null);
        setServiceAvailable(false);
        addedRef.current = new Set();
        if (serviceUrl === null || key === null) return undefined;
        let cancelled = false;
        fetch(`${serviceUrl}/health`)
            .then((health) => {
                if (cancelled || !health.ok) return null;
                setServiceAvailable(true);
                return fetch(`${serviceUrl}/jobs?key=${encodeURIComponent(key)}`);
            })
            .then((response) => (response && response.ok && !cancelled ? response.json() : null))
            .then((existing) => {
                if (!existing || cancelled) return;
                setJob(existing);
                addTracks(existing);
                if (existing.status === 'queued' || existing.status === 'running') poll(existing.id);
            })
            .catch(() => null); // no service: the menu row stays hidden
        return () => {
            cancelled = true;
            stopPolling();
        };
    }, [serviceUrl, key]);

    const generate = useCallback(() => {
        if (serviceUrl === null || key === null || mediaUrl === null) return;
        setRequestError(null);
        selectOnArrivalRef.current = true;
        const hints = (stream && stream.behaviorHints) || {};
        fetch(`${serviceUrl}/jobs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mediaUrl, key, targets, stremioId, filename: hints.filename || null, videoHash: hints.videoHash || null }),
        })
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then((created) => {
                setJob(created);
                addTracks(created);
                if (created.status === 'queued' || created.status === 'running') poll(created.id);
            })
            .catch(() => setRequestError('SUBTITLES_AI_ERROR_SERVICE'));
    }, [serviceUrl, key, mediaUrl, targets, stremioId, stream, addTracks, poll]);

    const missingTarget = job === null || targets.some((language) => (job.outputs || []).indexOf(language) === -1);
    return {
        available: serviceAvailable && mediaUrl !== null && key !== null,
        status: job === null ? 'idle' : job.status,
        stage: job ? job.stage : null,
        progress: job !== null ? Math.round((job.progress || 0) * 100) : 0,
        error: requestError || (job && job.status === 'failed' ? job.error : null),
        canGenerate: missingTarget && (job === null || job.status === 'done' || job.status === 'failed'),
        generate,
    };
};

export default useSubtitleGeneration;
