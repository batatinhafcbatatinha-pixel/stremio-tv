// The seek strip's pictures made by the TV (src/frames), answered like
// useSeekFrames' fetchFrame: { src, time }. One worker per film, which the
// X-Ray shares: with a 4K decoder each, the Samsung ran out of memory.
import { holdLearning } from './xray/tvFaces';

const TIMEOUT = 20000;

const createWorker = (url) => {
    const worker = new Worker('scripts/frames.js');
    const waiting = new Map();
    let next = 0;
    let closed = false;
    const finish = (id, settle) => {
        const entry = waiting.get(id);
        if (!entry) return;
        waiting.delete(id);
        clearTimeout(entry.timer);
        settle(entry);
        if (waiting.size === 0) holdLearning(false);
    };
    // Given up on: its turn goes to the next one.
    const drop = (id, reason) => {
        if (!waiting.has(id)) return;
        worker.postMessage({ cancel: id });
        finish(id, ({ reject }) => reject(new Error(reason)));
    };
    const giveUp = (id) => setTimeout(() => drop(id, 'timeout'), TIMEOUT);
    worker.onmessage = ({ data: { id, started, blob, time, error } }) => {
        if (started) {
            // The wait behind another scene does not count.
            const entry = waiting.get(id);
            if (!entry) return;
            clearTimeout(entry.timer);
            entry.timer = giveUp(id);
            return;
        }
        finish(id, ({ resolve, reject }) => {
            if (error) reject(new Error(error));
            else resolve({ blob, time });
        });
    };
    worker.onerror = () => Array.from(waiting.keys()).forEach((id) => finish(id, ({ reject }) => reject(new Error('worker'))));
    worker.postMessage({ url });
    return {
        frame: (seconds, width, signal) => new Promise((resolve, reject) => {
            if (closed || (signal && signal.aborted)) {
                reject(new Error('closed'));
                return;
            }
            const id = next++;
            waiting.set(id, { resolve, reject, timer: giveUp(id) });
            if (signal) signal.addEventListener('abort', () => drop(id, 'cancelled'));
            holdLearning(true);
            worker.postMessage({ id, url, seconds, width });
        }),
        close: () => {
            closed = true;
            worker.terminate();
            Array.from(waiting.keys()).forEach((id) => finish(id, ({ reject }) => reject(new Error('closed'))));
        },
    };
};

let shared = null; // { url, film, users }
const openFilm = (url) => {
    if (shared === null || shared.url !== url) shared = { url, film: createWorker(url), users: 0 };
    const mine = shared;
    mine.users += 1;
    let open = true;
    return {
        frame: mine.film.frame,
        close: () => {
            if (!open) return;
            open = false;
            mine.users -= 1;
            if (mine.users > 0) return;
            mine.film.close();
            if (shared === mine) shared = null;
        },
    };
};

export const createTvFrames = (url, width) => {
    const film = openFilm(url);
    return {
        frame: (seconds, signal) => film.frame(seconds, width, signal).then(({ blob, time }) => ({ src: URL.createObjectURL(blob), time })),
        close: film.close,
    };
};

// One scene as a picture (blob), for the X-Ray.
export const openTvScenes = openFilm;
