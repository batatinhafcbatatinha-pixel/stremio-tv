// Loads seek strip frames two at a time (latest wanted first), downscaled
// and cached. After a few failures in a row it stops trying.
import { useEffect, useMemo, useRef, useState } from 'react';
import { frameUrlFactory, toBucket, BUCKET_MS } from './seekFrames';

const WIDTH = 384;
const MAX_CACHE = 120;
const MAX_FAILURES = 3;
const TIMEOUT = 20000;
// Two at once: each takes seconds of ffmpeg on the server.
const PARALLEL = 2;
// While a scene's own frame loads, a frame at most this far from it stands in:
// under half the strip's gap (10 s at least), so two scenes never show one frame.
const NEAR = 4500;

const loadImage = (src) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('frame did not decode'));
    image.src = src;
});

// Big frames (up to 4K) are drawn down to WIDTH so the TV keeps little in memory.
const shrink = (blob) => {
    const url = URL.createObjectURL(blob);
    return loadImage(url).then((image) => {
        if (!image.naturalWidth || image.naturalWidth <= WIDTH) return url;
        const canvas = document.createElement('canvas');
        canvas.width = WIDTH;
        canvas.height = Math.max(1, Math.round(image.naturalHeight * WIDTH / image.naturalWidth));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        return new Promise((resolve) => canvas.toBlob((small) => resolve(URL.createObjectURL(small || blob)), 'image/jpeg', 0.8));
    }, (error) => {
        URL.revokeObjectURL(url);
        throw error;
    });
};

const fetchFrame = (url, controller) => {
    const timer = setTimeout(() => controller && controller.abort(), TIMEOUT);
    return fetch(url, controller ? { signal: controller.signal } : undefined)
        .then((response) => {
            if (!response.ok) throw new Error(`frame ${response.status}`);
            return response.blob();
        })
        .then((blob) => {
            if (blob.size === 0 || !/^image\//.test(blob.type || 'image/jpeg')) throw new Error('not an image');
            return shrink(blob);
        })
        .then((src) => {
            clearTimeout(timer);
            return src;
        }, (error) => {
            clearTimeout(timer);
            throw error;
        });
};

// wanted: times (ms) in order of importance; null entries are skipped.
// Returns { available, frameAt(time) } where frameAt gives the cached frame
// of that time's bucket, or the nearest one within half a minute.
const useSeekFrames = (stream, serverUrl, wanted) => {
    const build = useMemo(() => frameUrlFactory(stream, serverUrl), [stream, serverUrl]);
    const [failed, setFailed] = useState(false);
    const [, setVersion] = useState(0);
    const cache = useRef(new Map());
    const busy = useRef(new Map());
    const failures = useRef(0);
    const wantedRef = useRef([]);
    wantedRef.current = wanted.filter((time) => typeof time === 'number').map(toBucket);

    const pump = useRef(null);
    pump.current = () => {
        // Complete the target before starting speculative neighbours. A
        // torrent seek can otherwise compete with speech for distant pieces.
        const target = wantedRef.current[0];
        const limit = stream?.infoHash && !cache.current.has(target) ? 1 : PARALLEL;
        if (build === null || failed || busy.current.size >= limit) return;
        const bucket = wantedRef.current.find((value) => !cache.current.has(value) && !busy.current.has(value));
        if (bucket === undefined) return;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        busy.current.set(bucket, controller);
        const url = build(Math.round((bucket + BUCKET_MS / 2) / 1000));
        fetchFrame(stream?.infoHash ? url + '&preview=384' : url, controller)
            .then((src) => {
                if (controller && controller.signal.aborted) {
                    URL.revokeObjectURL(src);
                    return;
                }
                failures.current = 0;
                cache.current.set(bucket, src);
                while (cache.current.size > MAX_CACHE) {
                    const oldest = cache.current.keys().next().value;
                    URL.revokeObjectURL(cache.current.get(oldest));
                    cache.current.delete(oldest);
                }
                setVersion((value) => value + 1);
            }, () => {
                if (!wantedRef.current.includes(bucket)) return;
                failures.current += 1;
                if (failures.current >= MAX_FAILURES) setFailed(true);
                else cache.current.set(bucket, null); // do not ask for this one again
            })
            .then(() => {
                busy.current.delete(bucket);
                pump.current();
            });
        pump.current();
    };

    const key = wantedRef.current.join(',');
    useEffect(() => {
        // Free slots for the new seek target. A discarded request isn't a
        // failure of the streaming server.
        busy.current.forEach((controller, bucket) => {
            if (controller && !wantedRef.current.includes(bucket)) controller.abort();
        });
        const timer = setTimeout(() => pump.current(), 120);
        return () => clearTimeout(timer);
    }, [key, build, failed]);

    useEffect(() => {
        failures.current = 0;
        setFailed(false);
    }, [build]);

    useEffect(() => () => {
        wantedRef.current = [];
        busy.current.forEach(controller => controller && controller.abort());
        cache.current.forEach((src) => src && URL.revokeObjectURL(src));
        cache.current.clear();
    }, []);

    const frameAt = (time) => {
        if (typeof time !== 'number') return null;
        const bucket = toBucket(time);
        if (cache.current.get(bucket)) return cache.current.get(bucket);
        let best = null;
        let distance = NEAR;
        cache.current.forEach((src, other) => {
            if (src && Math.abs(other - bucket) < distance) {
                best = src;
                distance = Math.abs(other - bucket);
            }
        });
        return best;
    };

    // Only once a frame came back: a server without ffmpeg (the one inside LG
    // TVs) would otherwise flash an empty strip until its errors add up.
    let any = false;
    cache.current.forEach((src) => {
        if (src) any = true;
    });
    return { available: build !== null && !failed && any, frameAt };
};

export default useSeekFrames;
