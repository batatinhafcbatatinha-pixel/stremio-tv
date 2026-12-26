// Artwork decoded and scaled in a worker, then handed to a canvas.
//
// The TVs raster in software with a tiny decoded-image cache: an <img> or a CSS
// background is decoded again every time it comes back on screen, and the
// frame waits for it (~15 ms per poster, ~250 ms per backdrop on the Samsung;
// a ↓ on the home took 200-500 ms). Decoding ahead does not help, and drawing a
// big image into a 2D canvas decodes it again in the frame. Here a worker
// fetches the file, decodes it and scales it to the exact size it is drawn
// at; the bitmap is copied into a canvas, which keeps the pixels.
import { useLayoutEffect, useRef, useState } from 'react';
import { createBitmapCache, createDrawQueue, createRequestQueue } from './imageQueue';
import { SMALL_TV } from './smallTv';

const WORKER = `
const scaled = async (url, width, height, anchorTop) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const full = await createImageBitmap(await response.blob());
    // Cover: crop the source to the box's proportions, then scale.
    const scale = Math.max(width / full.width, height / full.height);
    const sw = Math.min(full.width, Math.round(width / scale));
    const sh = Math.min(full.height, Math.round(height / scale));
    const sx = Math.round((full.width - sw) / 2);
    const sy = anchorTop ? 0 : Math.round((full.height - sh) / 2);
    const bitmap = await createImageBitmap(full, sx, sy, sw, sh, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
    full.close();
    return bitmap;
};
onmessage = (event) => {
    const { id, url, width, height, anchorTop } = event.data;
    scaled(url, width, height, anchorTop).then(
        (bitmap) => postMessage({ id, bitmap }, [bitmap]),
        (error) => postMessage({ id, error: String(error) }),
    );
};
`;

let worker = null;
let nextId = 0;
const waiting = new Map(); // id -> { resolve, reject }

// Six at a time: the browser's connections per host, and the first row of a
// grid (asked for first) is no longer decoded together with the next ones.
// The deadline of a request starts when it is sent: counted from the queue,
// a busy library page sent posters to the plain <img> fallback while the
// worker was fine (round 3).
const deadlines = new Map(); // id -> timer
const clearDeadline = (id) => {
    clearTimeout(deadlines.get(id));
    deadlines.delete(id);
};
const expire = (id) => {
    deadlines.delete(id);
    requests.done(id);
    const entry = waiting.get(id);
    if (entry && waiting.delete(id)) entry.reject(new Error('timeout'));
};
const requests = createRequestQueue({
    limit: 6,
    send: (message) => {
        deadlines.set(message.id, setTimeout(() => expire(message.id), REQUEST_TIMEOUT_MS));
        getWorker().postMessage(message);
    },
});
const draws = createDrawQueue({ perFrame: 3, schedule: (run) => requestAnimationFrame(run) });
// ~90 posters (175x260 px, 180 KB each); a hero backdrop is 1.7 MB at 0.6x, 3.8 MB at 0.9x.
const bitmaps = createBitmapCache({ maxBytes: 16 * 1024 * 1024 });

const getWorker = () => {
    if (worker === null) {
        worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
        worker.onmessage = (event) => {
            const { id, bitmap, error } = event.data;
            requests.done(id);
            const entry = waiting.get(id);
            if (!entry) {
                if (bitmap) bitmap.close();
                return;
            }
            waiting.delete(id);
            if (bitmap) entry.resolve(bitmap);
            else entry.reject(new Error(error));
        };
    }
    return worker;
};

export const canUseWorkerImages = (() => {
    try {
        return !SMALL_TV && typeof Worker === 'function' && typeof createImageBitmap === 'function' && typeof Blob === 'function';
    } catch (error) {
        return false;
    }
})();

// An ImageBitmap of `url` covering width x height; `cancel()` drops interest.
// A request the worker never answers (the TV can stop it in the background)
// gives up, so the caller falls back to a plain <img> instead of a blank box.
const REQUEST_TIMEOUT_MS = 20000;

// Resolves with { bitmap, release }: release() once the bitmap is drawn
// (it goes back to the cache, or is closed when it was not kept).
// Pictures asked for before anything shows them (warmImages): a canvas that
// wants one meanwhile waits for it instead of asking a second time.
const warming = new Map(); // key -> promise settled once it is in the cache (or failed)

const requestBitmap = (url, width, height, anchorTop, priority) => {
    const key = `${url}|${width}x${height}|${anchorTop ? 't' : 'c'}`;
    const pending = warming.get(key);
    if (pending) {
        let cancelled = false;
        let inner = null;
        return {
            promise: pending.then(() => {
                if (cancelled) throw new Error('cancelled');
                inner = requestBitmap(url, width, height, anchorTop, priority);
                return inner.promise;
            }),
            cancel: () => {
                cancelled = true;
                if (inner) inner.cancel();
            },
        };
    }
    const cached = bitmaps.take(key);
    if (cached !== null) {
        return { promise: Promise.resolve({ bitmap: cached, release: () => bitmaps.release(key) }), cancel: () => undefined };
    }
    const id = nextId++;
    const promise = new Promise((resolve, reject) => {
        const settle = (callback) => (value) => {
            clearDeadline(id);
            callback(value);
        };
        waiting.set(id, { resolve: settle(resolve), reject: settle(reject) });
        requests.add(id, { id, url, width, height, anchorTop }, priority);
    }).then((bitmap) => (bitmaps.put(key, bitmap, width * height * 4) ?
        { bitmap, release: () => bitmaps.release(key) }
        :
        { bitmap, release: () => bitmap.close() }));
    return {
        promise,
        // A sent request keeps its deadline: if the worker never answers,
        // that still frees its turn.
        cancel: () => {
            requests.cancel(id);
            waiting.delete(id);
        },
    };
};

// A canvas ref and the state of its picture: the canvas shows `url` covering
// its own box once the worker is done. `failed` asks the caller for a fallback.
// The TVs draw the interface at 1920x1080 and scale it to the panel, though
// the LG reports a devicePixelRatio of 2: a picture at 2x would be 4 times the
// pixels to keep and composite for nothing.
const RATIO = 1;

// The TV can throw a canvas's pixels away and leave it blank: while a video
// plays (the hidden home under the player) or while the app sits in the
// background. Nothing tells the page on the older TVs, so on the way back
// every live canvas looks at one pixel and draws itself again if it is empty.
const painters = new Set();

export const repaintImages = () => painters.forEach((repaint) => repaint());

if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) setTimeout(repaintImages, 0);
    });
}

const isBlank = (element) => {
    try {
        const context = element.getContext('2d');
        if (!context || (typeof context.isContextLost === 'function' && context.isContextLost())) return true;
        const pixel = context.getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1).data;
        return pixel[3] === 0;
    } catch (error) {
        return false;
    }
};

// scale: drawn at that share of the box (the canvas is stretched back).
// finish(context, width, height): runs once after the picture is drawn.
// priority: asked of the worker before the others (the hero over posters).
// The first posters of the home ("Continue watching"), remembered as drawn
// and asked for at the next start while the core loads (~1.3 s to ~2.6 s on
// the Samsung): their cards had images 1-1.5 s after their names (round 4).
const WARM_KEY = 'tv.warmImages';
const WARM_COUNT = 8;
const remembered = [];
let saveTimer = null;
const rememberImage = (slot, entry) => {
    if (slot < 0 || slot >= WARM_COUNT) return;
    const previous = remembered[slot];
    if (previous && previous.url === entry.url && previous.width === entry.width && previous.height === entry.height) return;
    remembered[slot] = entry;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        try {
            window.localStorage.setItem(WARM_KEY, JSON.stringify(remembered.filter(Boolean)));
        } catch (error) {
            // storage unavailable or full
        }
    }, 1000);
};

const isEntry = (entry) => entry && typeof entry.url === 'string' && /^https?:\/\//.test(entry.url) &&
    Number.isInteger(entry.width) && Number.isInteger(entry.height) && entry.width > 0 && entry.height > 0 &&
    entry.width <= 4096 && entry.height <= 4096;

export const readWarmImages = (storage) => {
    try {
        const entries = JSON.parse(storage.getItem(WARM_KEY) || '[]');
        return Array.isArray(entries) ? entries.filter(isEntry).slice(0, WARM_COUNT) : [];
    } catch (error) {
        return [];
    }
};

// Fetches, decodes and keeps the remembered pictures before a canvas asks.
export const warmImages = () => {
    if (!canUseWorkerImages) return;
    readWarmImages(window.localStorage).forEach(({ url, width, height, anchorTop }) => {
        const key = `${url}|${width}x${height}|${anchorTop ? 't' : 'c'}`;
        if (warming.has(key)) return;
        const request = requestBitmap(url, width, height, !!anchorTop, 0);
        const done = request.promise.then((result) => result.release(), () => null).then(() => {
            warming.delete(key);
        });
        warming.set(key, done);
    });
};

// rememberAt: this picture's place among the first of the home (warmImages).
export const useWorkerImage = (url, { anchorTop = false, scale = 1, finish = null, priority = 0, rememberAt = null } = {}) => {
    const canvas = useRef(null);
    const [state, setState] = useState({ url: null, shown: false, failed: false });
    const [generation, setGeneration] = useState(0);
    const drawn = useRef(false);
    // Mounted with no size (a screen hidden with display: none, like the home
    // under the player): drawn once it has one, on the next repaintImages.
    const sizeless = useRef(false);
    useLayoutEffect(() => {
        const element = canvas.current;
        if (!url || !element) return undefined;
        const repaint = () => {
            const waiting = sizeless.current && element.clientWidth > 0 && element.clientHeight > 0;
            if (waiting || (drawn.current && isBlank(element))) setGeneration((value) => value + 1);
        };
        painters.add(repaint);
        element.addEventListener('contextrestored', repaint);
        return () => {
            painters.delete(repaint);
            element.removeEventListener('contextrestored', repaint);
        };
    }, [url]);
    useLayoutEffect(() => {
        const element = canvas.current;
        drawn.current = false;
        sizeless.current = false;
        if (!url || !element) return undefined;
        const width = Math.round(element.clientWidth * RATIO * scale);
        const height = Math.round(element.clientHeight * RATIO * scale);
        if (width === 0 || height === 0) {
            sizeless.current = true;
            return undefined;
        }
        const request = requestBitmap(url, width, height, anchorTop, priority);
        let alive = true;
        let unqueue = null;
        let release = null;
        request.promise.then((result) => {
            if (!alive) {
                result.release();
                return;
            }
            release = result.release;
            unqueue = draws.add(() => {
                unqueue = null;
                element.width = width;
                element.height = height;
                // Already decoded and at size: a plain copy. (A 'bitmaprenderer'
                // canvas would skip even that, but the Samsung shows it blank.)
                // Drawn at the box size: older TVs (Chrome 68) ignore resizeWidth/Height.
                const context = element.getContext('2d');
                try {
                    context.drawImage(result.bitmap, 0, 0, width, height);
                } catch (error) {
                    setState({ url, shown: false, failed: true });
                    return;
                } finally {
                    release = null;
                    result.release();
                }
                if (finish) finish(context, width, height);
                if (typeof rememberAt === 'number') rememberImage(rememberAt, { url, width, height, anchorTop });
                drawn.current = true;
                setState({ url, shown: true, failed: false });
            });
        }, () => alive && setState({ url, shown: false, failed: true }));
        return () => {
            alive = false;
            request.cancel();
            if (unqueue) unqueue();
            if (release) release();
        };
    }, [url, generation]);
    const current = state.url === url ? state : { shown: false, failed: false };
    return { canvas, shown: current.shown, failed: current.failed };
};
