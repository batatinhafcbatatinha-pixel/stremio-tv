// X-Ray on pause: who is on screen. The TV cannot run a face model, so the
// companion service (stremio-subgen, POST /xray/faces) looks at the paused
// frame and compares the faces with the cast photos; the TV only draws the
// result. Nothing is fetched for people who never pause.
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadCast } from './cast';

export const MAX_SCENE = 4;
// The frame after a seek while paused, and no request for a pause that is
// only a blink.
const SETTLE_MS = 600;
const TIMEOUT_MS = 40000;

const decodeEntities = (text) => String(text).replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, '\'').replace(/&quot;/g, '"');

// Members shown for a /xray/faces answer: named faces, left to right.
export const sceneFrom = (answer, cast) => {
    if (!answer || !Array.isArray(answer.faces) || !Array.isArray(cast)) return [];
    return answer.faces
        .filter((face) => Number.isInteger(face.actor) && cast[face.actor])
        .sort((a, b) => a.box[0] - b.box[0])
        .map((face) => cast[face.actor])
        .slice(0, MAX_SCENE);
};

const useXray = ({ active, meta, videoId, mediaUrl, timeMs, companionUrl }) => {
    const [cast, setCast] = useState(null);
    const [scene, setScene] = useState([]);
    const answers = useRef(new Map());
    const imdbId = meta ? meta.id : '';
    const type = meta ? meta.type : '';
    const billing = useMemo(() => ((meta && meta.links) || []).filter((link) => link.category === 'Cast').map((link) => decodeEntities(link.name)), [meta]);
    const usable = active && companionUrl !== null && mediaUrl !== null;

    useEffect(() => {
        setCast(null);
        setScene([]);
        answers.current.clear();
    }, [imdbId, videoId, mediaUrl]);

    // The cast, the first time it is needed.
    useEffect(() => {
        if (!usable || cast !== null || (type !== 'series' && type !== 'movie')) return undefined;
        let cancelled = false;
        loadCast(type, imdbId, videoId, billing).catch(() => []).then((loaded) => {
            if (!cancelled) setCast(loaded);
        });
        return () => {
            cancelled = true;
        };
    }, [usable, cast, type, imdbId, videoId, billing]);

    // The faces of this frame (one answer per second of the video).
    const second = typeof timeMs === 'number' ? Math.round(timeMs / 1000) : null;
    useEffect(() => {
        setScene([]);
        if (!usable || second === null || !cast || cast.length === 0) return undefined;
        if (answers.current.has(second)) {
            setScene(sceneFrom(answers.current.get(second), cast));
            return undefined;
        }
        let cancelled = false;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = setTimeout(() => {
            const giveUp = setTimeout(() => controller && controller.abort(), TIMEOUT_MS);
            fetch(`${companionUrl}/xray/faces`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ url: mediaUrl, time: second * 1000, cast: cast.map((member) => ({ actor: member.actor, photo: member.photo })) }),
                signal: controller ? controller.signal : undefined,
            })
                .then((response) => (response.ok ? response.json() : null))
                .then((answer) => {
                    if (answer) answers.current.set(second, answer);
                    if (!cancelled) setScene(sceneFrom(answer, cast));
                })
                .catch(() => null)
                .finally(() => clearTimeout(giveUp));
        }, SETTLE_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [usable, second, cast, companionUrl, mediaUrl]);

    return scene;
};

export default useXray;
