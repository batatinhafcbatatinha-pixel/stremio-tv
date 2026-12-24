// Pictures of the seek strip: { id, url, seconds, width } -> { id, blob, time },
// with { id, started } once its turn to be read comes. { cancel: id } drops one.
import { createSceneReader } from './sceneReader';

// Two scenes often share a keyframe, and the X-Ray looks at one the strip may
// show next: the last pictures are kept, small ones and a few wide ones.
const KEPT = 24;
const KEPT_WIDE = 2;
const WIDE = 640;

let reader = null;
let source = null;
let kept = [];
const jobs = new Map();

const keep = (picture) => {
    kept.push(picture);
    const wide = kept.filter(({ width }) => width > WIDE);
    if (wide.length > KEPT_WIDE) kept.splice(kept.indexOf(wide[0]), 1);
    if (kept.length > KEPT) kept.shift();
};

const toBlob = (canvas) => canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });

const smaller = async (blob, width) => {
    const image = await createImageBitmap(blob);
    const size = Math.min(width, image.width);
    const canvas = new OffscreenCanvas(size, Math.max(1, Math.round(image.height * size / image.width)));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return toBlob(canvas);
};

const pictureOf = async (from, { id, seconds, width }, signal) => {
    const time = await from.timeOf(seconds);
    const same = time === null ? [] : kept.filter((picture) => picture.time === time);
    const exact = same.find((picture) => picture.width === width);
    if (exact) return exact;
    const wider = same.find((picture) => picture.width > width);
    if (wider) return { time, width, blob: await smaller(wider.blob, width) };
    const scene = await from.at(seconds, width, signal, () => self.postMessage({ id, started: true }));
    return { time: scene.time, width, blob: await toBlob(scene.canvas) };
};

// Without an id it only opens the film, ahead of the first scene.
self.onmessage = async ({ data }) => {
    const { id, url, cancel } = data;
    if (cancel !== undefined) {
        if (jobs.has(cancel)) jobs.get(cancel).abort();
        return;
    }
    const job = new AbortController();
    try {
        if (source !== url) {
            jobs.forEach((other) => other.abort());
            if (reader) reader.close();
            reader = createSceneReader(url);
            source = url;
            kept = [];
        }
        if (id === undefined) return;
        jobs.set(id, job);
        const picture = await pictureOf(reader, data, job.signal);
        if (source === url && !kept.includes(picture)) keep(picture);
        self.postMessage({ id, blob: picture.blob, time: picture.time });
    } catch (error) {
        if (source === url && reader && id !== undefined) {
            reader.ready.catch(() => { source = null; });
        }
        self.postMessage({ id, error: String(error && error.message || error) });
    } finally {
        jobs.delete(id);
    }
};
