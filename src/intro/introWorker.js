// Listens to the first minutes of an episode, as they arrive, for the intro:
// the theme of the season when the TV already knows it, else what the episode
// has in common with another one heard before. Posts the fingerprint piece by
// piece, the intro as soon as it is heard, and { end } when it stops.
import { mix, openAudio } from '../voice/filmAudio';
import { FRAME, HOP, RATE, createComparer, createHasher, createLocator } from './fingerprint';

const PIECE = 15 * RATE;
// Between two comparisons with another episode, in frames (about 15 s).
const EVERY = 230;

// How far (s) it may listen for now; the film on screen comes first.
let limit = 0;
let wake = null;
const allowed = async (at) => {
    while (at > limit) await new Promise((resolve) => { wake = resolve; });
};

const run = async ({ url, seconds, theme, other }) => {
    const sound = await openAudio(url);
    const hash = createHasher();
    const print = new Uint32Array(Math.ceil(seconds * RATE / HOP) + 1);
    let heard = 0;
    let compared = 0;
    let best = 0;
    let known = theme ? createLocator(theme) : null;
    const compare = other ? createComparer(other) : null;
    const found = (from, length) => {
        self.postMessage({ from, length });
        best = length;
    };
    // True once there is nothing more to hear for.
    const look = (last) => {
        const now = print.subarray(0, heard);
        if (known) {
            const at = known(now);
            if (at !== -1) {
                found(at, theme.length);
                return true;
            }
            if (!last) return false;
            known = null; // another opening from this episode on
        }
        if (!compare || (!last && heard - compared < EVERY)) return false;
        compared = heard;
        const common = compare(now);
        // Still playing at the end of what was heard: wait for the rest.
        if (common === null || common.length <= best || (!last && common.a + common.length > heard - 80)) return false;
        found(common.a, common.length);
        return false;
    };
    let pcm = new Float32Array(PIECE + FRAME + 4 * RATE);
    let origin = 0;
    const flush = (samples) => {
        const frames = Math.floor((samples - FRAME) / HOP) + 1;
        if (frames <= 0) return false;
        const hashes = Uint32Array.from(hash(pcm, frames)).subarray(0, print.length - heard);
        print.set(hashes, heard);
        heard += hashes.length;
        self.postMessage({ hashes });
        const rest = new Float32Array(pcm.length);
        rest.set(pcm.subarray(frames * HOP));
        pcm = rest;
        origin += frames * HOP;
        return look(false);
    };
    for await (const sample of sound.samples(0, seconds)) {
        let done = false;
        // A gap in the sound may be longer than one piece.
        while (!done && sample.timestamp * RATE - origin >= PIECE + FRAME) done = flush(PIECE + FRAME);
        if (!done) mix(sample, pcm, origin / RATE, RATE);
        const at = sample.timestamp;
        sample.close();
        if (done) return;
        if (at > limit) await allowed(at);
    }
    if (!flush(Math.min(pcm.length, seconds * RATE - origin))) look(true);
};

self.onmessage = ({ data }) => {
    if (data.upTo !== undefined) {
        limit = data.upTo;
        if (wake) wake();
        return;
    }
    run(data).then(() => self.postMessage({ end: true }), (error) => self.postMessage({ end: true, error: String(error && error.message || error) }));
};
