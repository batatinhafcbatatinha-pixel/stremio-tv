// Scene frames from sprite sheets the local service (stremio-subgen
// /sprites) makes once for the whole video, as on the web: no ffmpeg run per
// frame, so the strip shows at once. Used only when the sheets cover the
// whole video; otherwise the frame-by-frame loader (useSeekFrames) is used.
import { useEffect, useRef, useState } from 'react';
import { companionServiceUrl } from '../common/companion';
import { streamMediaUrl } from '../common/streamMediaUrl';
import { parseSpriteVtt, cueAt } from './spriteVtt';

const POLL_MS = 6000;
// Crops kept as small JPEG data URLs; a TV has little memory.
const MAX_CROPS = 150;

const useSpriteFrames = (stream, serverUrl, durationMs) => {
    const serviceUrl = companionServiceUrl(serverUrl);
    const mediaUrl = streamMediaUrl(stream, serverUrl);
    const seconds = typeof durationMs === 'number' && isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs / 1000) : null;
    const [cues, setCues] = useState([]);
    const [complete, setComplete] = useState(false);
    const [, setVersion] = useState(0);
    const base = useRef(null);
    const sheets = useRef(new Map());
    const crops = useRef(new Map());

    useEffect(() => {
        setCues([]);
        setComplete(false);
        base.current = null;
        sheets.current = new Map();
        crops.current = new Map();
        if (!serviceUrl || !mediaUrl || seconds === null) return undefined;
        let cancelled = false;
        let timer = null;
        const refresh = () => fetch(`${serviceUrl}/sprites`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mediaUrl, key: `url:${mediaUrl.split('?')[0]}`, duration: seconds }),
        })
            .then((response) => (response.ok ? response.json() : null))
            .then((job) => {
                if (cancelled || !job) return null;
                base.current = `${serviceUrl}/sprites/${job.id}/`;
                return fetch(`${base.current}sprites.vtt`, { cache: 'no-store' })
                    .then((response) => (response.ok ? response.text() : ''))
                    .then((text) => {
                        if (cancelled) return;
                        setCues(parseSpriteVtt(text));
                        setComplete(job.status === 'done');
                        if (job.status === 'running') timer = setTimeout(refresh, POLL_MS);
                    });
            })
            .catch(() => {
                // No service: the frame-by-frame loader stays in use.
            });
        refresh();
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [serviceUrl, mediaUrl, seconds]);

    const crop = (cue) => {
        const id = `${cue.sheet}#${cue.x},${cue.y}`;
        if (crops.current.has(id)) return crops.current.get(id);
        if (base.current === null) return null;
        let sheet = sheets.current.get(cue.sheet);
        if (!sheet) {
            sheet = new Image();
            sheet.crossOrigin = 'anonymous';
            sheet.onload = () => setVersion((value) => value + 1);
            sheet.src = `${base.current}${cue.sheet}`;
            sheets.current.set(cue.sheet, sheet);
        }
        if (!sheet.complete || !sheet.naturalWidth) return null;
        try {
            const canvas = document.createElement('canvas');
            canvas.width = cue.w;
            canvas.height = cue.h;
            canvas.getContext('2d').drawImage(sheet, cue.x, cue.y, cue.w, cue.h, 0, 0, cue.w, cue.h);
            const url = canvas.toDataURL('image/jpeg', 0.8);
            crops.current.set(id, url);
            while (crops.current.size > MAX_CROPS) crops.current.delete(crops.current.keys().next().value);
            return url;
        } catch (error) {
            return null;
        }
    };

    const frameAt = (time) => {
        if (typeof time !== 'number') return null;
        const cue = cueAt(cues, time / 1000);
        return cue ? crop(cue) : null;
    };

    return { available: complete && cues.length > 0, frameAt };
};

export default useSpriteFrames;
