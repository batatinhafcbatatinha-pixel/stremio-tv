// Loads seek strip frames two at a time (one for slow torrents), latest wanted
// first, downscaled and cached. After a few failures in a row it stops trying.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createTvFrames } from './tvFrames';
import { holdListening, isListening } from './subtitleSync/tvSpeech';
import { frameUrlFactory, toBucket, assignScenes, worthKeeping, BUCKET_MS } from './seekFrames';

const WIDTH = 384;
const MAX_CACHE = 120;
const MAX_FAILURES = 3;
const TIMEOUT = 20000;
// The TV reads the film's index ahead of the first arrow, but only once the
// film is playing (the first arrow took 7 s without it) and nobody listens for
// the subtitles: with three readers at once the TV's torrent server stalled.
const OPEN_AHEAD_MS = 10000;
// Two at once: each takes seconds of ffmpeg on the server. A torrent frame
// also makes the server fetch pieces far apart: two at once split the
// swarm between them and timed out (2 of 7 on the PC), so one at a time.
const PARALLEL = 2;
// ...unless the torrent's frames come back fast (the server already has the
// pieces): then two, so the five scenes fill while the arrows move (round 4:
// 1-2 of 5 with a key every 1.5 s).
const FAST_MS = 3000;
// The PC's server of this project (it says which frame it sent) answers many
// scenes from one pass of ffmpeg, so it gets the whole strip at once.
const PARALLEL_SCENES = 6;
// While a scene's own frame loads, a frame at most this far from it stands in:
// this many ms, or this much of the strip's gap.
const NEAR = 4500;
const NEAR_GAP = 0.75;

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
    let time = null;
    return fetch(url, controller ? { signal: controller.signal } : undefined)
        .then((response) => {
            if (!response.ok) throw new Error(`frame ${response.status}`);
            const header = response.headers.get('x-frame-time');
            if (header !== null && /^\d+$/.test(header)) time = Number(header);
            return response.blob();
        })
        .then((blob) => {
            if (blob.size === 0 || !/^image\//.test(blob.type || 'image/jpeg')) throw new Error('not an image');
            return shrink(blob);
        })
        .then((src) => {
            clearTimeout(timer);
            return { src, time };
        }, (error) => {
            clearTimeout(timer);
            throw error;
        });
};

// wanted: times (ms) in order of importance; null entries are skipped.
// strip: { times, gap } of the scenes on screen.
// tvUrl: the film's address when the TV cuts the scenes itself (tvFrames.js);
// playing: it is past its first buffering.
// Returns { available, frameAt(time) } where frameAt gives the frame of a
// scene of the strip (assignScenes) or, for another time, the nearest one, and
// timeAt the moment of the film it was taken from (null when not known).
const useSeekFrames = (stream, serverUrl, wanted, strip, tvUrl = null, playing = false) => {
    // A film this TV cannot read (AV1, a server gone) goes back to the PC.
    const [tvFailed, setTvFailed] = useState(null);
    const local = tvUrl !== null && tvFailed !== tvUrl ? tvUrl : null;
    const build = useMemo(() => frameUrlFactory(stream, serverUrl), [stream, serverUrl]);
    const tvFrames = useRef(null);
    const [failed, setFailed] = useState(false);
    const [, setVersion] = useState(0);
    // bucket: { src, time }, or null when it failed.
    const cache = useRef(new Map());
    const busy = useRef(new Map());
    const failures = useRef(0);
    const fast = useRef(false);
    const scenes = useRef(false);
    const wantedRef = useRef([]);
    wantedRef.current = wanted.filter((time) => typeof time === 'number').map(toBucket);

    const pump = useRef(null);
    pump.current = () => {
        // The TV reads them one by one itself (sceneReader.js): the second is
        // read while the first decodes.
        const limit = local ? PARALLEL : scenes.current ? PARALLEL_SCENES : stream?.infoHash && !fast.current ? 1 : PARALLEL;
        if ((build === null && !local) || failed || busy.current.size >= limit) return;
        const bucket = wantedRef.current.find((value) => !cache.current.has(value) && !busy.current.has(value));
        if (bucket === undefined) return;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        busy.current.set(bucket, controller);
        const started = Date.now();
        const middle = (bucket + BUCKET_MS / 2) / 1000;
        const request = () => {
            if (local) {
                if (!tvFrames.current) tvFrames.current = createTvFrames(local, WIDTH);
                return tvFrames.current.frame(middle, controller ? controller.signal : undefined);
            }
            const url = build(Math.round(middle));
            return fetchFrame(stream?.infoHash ? url + '&preview=384' : url, controller);
        };
        request()
            .then(({ src, time }) => {
                if (controller && controller.signal.aborted) {
                    URL.revokeObjectURL(src);
                    return;
                }
                failures.current = 0;
                fast.current = Date.now() - started < FAST_MS;
                scenes.current = time !== null;
                // The same keyframe may answer two scenes.
                let same = null;
                if (time !== null) cache.current.forEach((frame) => {
                    if (frame && frame.time === time) same = frame;
                });
                if (same) URL.revokeObjectURL(src);
                cache.current.set(bucket, same || { src, time: time !== null ? time : bucket + BUCKET_MS / 2, known: time !== null });
                while (cache.current.size > MAX_CACHE) {
                    const oldest = cache.current.keys().next().value;
                    const frame = cache.current.get(oldest);
                    cache.current.delete(oldest);
                    if (frame && !Array.from(cache.current.values()).includes(frame)) URL.revokeObjectURL(frame.src);
                }
                setVersion((value) => value + 1);
            }, () => {
                if (!wantedRef.current.includes(bucket)) return;
                fast.current = false;
                failures.current += 1;
                if (failures.current >= MAX_FAILURES && local) setTvFailed(local);
                else if (failures.current >= MAX_FAILURES) setFailed(true);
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
        // failure of the streaming server. Not those close to the strip:
        // dropped at every key, none was ever finished (0 of 5 scenes with
        // an arrow every 1.2 s).
        busy.current.forEach((controller, bucket) => {
            if (controller && !worthKeeping(bucket, wantedRef.current)) controller.abort();
        });
        const timer = setTimeout(() => pump.current(), 120);
        return () => clearTimeout(timer);
    }, [key, build, failed, local]);

    useEffect(() => {
        failures.current = 0;
        scenes.current = false;
        setFailed(false);
    }, [build, local]);

    // Not for scenes fetched ahead with the strip closed.
    const onScreen = local !== null && Boolean(strip) && strip.times.some((time) => typeof time === 'number');
    useEffect(() => {
        holdListening(onScreen);
        return () => holdListening(false);
    }, [onScreen]);

    // Opened a while into the film or by the first scene, kept until another film.
    useEffect(() => {
        if (!local || !playing) return undefined;
        const timer = setInterval(() => {
            if (isListening()) return;
            clearInterval(timer);
            if (!tvFrames.current) tvFrames.current = createTvFrames(local, WIDTH);
        }, OPEN_AHEAD_MS);
        return () => clearInterval(timer);
    }, [local, playing]);
    useEffect(() => () => {
        if (tvFrames.current) tvFrames.current.close();
        tvFrames.current = null;
    }, [local]);

    useEffect(() => () => {
        wantedRef.current = [];
        busy.current.forEach(controller => controller && controller.abort());
        cache.current.forEach((frame) => frame && URL.revokeObjectURL(frame.src));
        cache.current.clear();
    }, []);

    const frames = new Map();
    cache.current.forEach((frame, bucket) => {
        if (!frame) return;
        if (!frames.has(frame)) frames.set(frame, { ...frame, own: [] });
        frames.get(frame).own.push(bucket);
    });
    const inHand = Array.from(frames.values());
    const shown = strip && strip.times.length > 0 ? assignScenes(strip.times, inHand, Math.max(NEAR, strip.gap * NEAR_GAP)) : new Map();
    const frameAt = (time) => {
        if (typeof time !== 'number') return null;
        if (strip && strip.times.includes(time)) return shown.get(time) || null;
        return assignScenes([time], inHand, NEAR).get(time) || null;
    };

    const timeAt = (time) => {
        const src = frameAt(time);
        const frame = src === null ? null : inHand.find((other) => other.src === src);
        return frame && frame.known ? frame.time : null;
    };

    // Only once a frame came back: a server without ffmpeg (the one inside LG
    // TVs) would otherwise flash an empty strip until its errors add up.
    const any = inHand.length > 0;
    // possible: frames can still come (the player waits for the target's).
    return { available: (build !== null || local !== null) && !failed && any, possible: (build !== null || local !== null) && !failed, onTv: local !== null, frameAt, timeAt };
};

export default useSeekFrames;
