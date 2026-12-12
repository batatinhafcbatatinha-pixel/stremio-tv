// Subtitles made by people (English and Portuguese) from the local service
// (stremio-subgen /human): already in the menu, nothing to install. The ones
// made for this exact file (OpenSubtitles hash, from the streaming server)
// come first; then the closest release name. Port of the web fork's hook.
import { useEffect, useRef } from 'react';

export const humanTrackId = (id, exact) => `${exact ? 'HUMAN_EXACT_' : 'HUMAN_'}${id}`;

// Without the file's hash (a direct link), ask anyway after a while.
const HASH_WAIT_MS = 6000;

const useHumanSubtitles = ({ stremioId, companionUrl, videoParams, duration, addExtraSubtitlesTracks, exactLabel, origin }) => {
    const askedRef = useRef(null);
    // The player's functions change on every render: kept in a ref so the
    // request is not cancelled by a re-render.
    const addRef = useRef(addExtraSubtitlesTracks);
    addRef.current = addExtraSubtitlesTracks;
    // Duration can fluctuate slightly during playback. Only restart when it
    // first becomes known, and send milliseconds for this particular file.
    const durationRef = useRef(duration);
    durationRef.current = duration;
    const hasDuration = typeof duration === 'number' && Number.isFinite(duration) && duration > 0;
    const hash = videoParams ? videoParams.hash || null : null;
    const size = videoParams ? videoParams.size || null : null;
    const filename = videoParams ? videoParams.filename || null : null;

    useEffect(() => {
        if (!companionUrl || typeof stremioId !== 'string' || stremioId.indexOf('tt') !== 0) return undefined;
        let cancelled = false;
        const ask = () => {
            const durationMs = hasDuration ? Math.round(durationRef.current || 0) : null;
            const key = `${hasDuration}|${filename || ''}|${stremioId}|${hash || ''}`;
            if (askedRef.current === key) return;
            const query = [['id', stremioId], ['hash', hash], ['size', size], ['filename', filename], ['duration_ms', durationMs]]
                .filter(([, value]) => value !== null && value !== undefined)
                .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
                .join('&');
            fetch(`${companionUrl}/human/list?${query}`)
                .then((response) => (response.ok ? response.json() : null))
                .then((body) => {
                    const subtitles = body && Array.isArray(body.subtitles) ? body.subtitles : [];
                    if (cancelled || subtitles.length === 0) return;
                    askedRef.current = key;
                    addRef.current(subtitles.map((subtitle) => ({
                        id: humanTrackId(subtitle.id, subtitle.exact),
                        lang: subtitle.lang,
                        label: `${subtitle.label}${subtitle.exact ? ` · ${exactLabel}` : ''}`,
                        origin,
                        url: subtitle.url,
                        embedded: false,
                    })));
                })
                .catch(() => {
                    askedRef.current = null; // service unreachable: try again on the next change
                });
        };
        if (hash !== null && hasDuration) {
            ask();
            return () => {
                cancelled = true;
            };
        }
        const timer = setTimeout(ask, HASH_WAIT_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [companionUrl, stremioId, hash, size, filename, hasDuration, exactLabel, origin]);
};

export default useHumanSubtitles;
