// The opening music is the same in every episode of a season: the stretch two
// episodes have in common is the intro. Same method as the companion service
// (stremio-subgen, skip.py): Haitsma-Kalker hashes, 32 bits every 64 ms.
const RATE = 8000;
const FRAME = 2048;
const HOP = 512;
const HOP_SECONDS = HOP / RATE;
const BANDS = 33;

const MIN_SECONDS = 12;
const MAX_SECONDS = 150;
const MATCH_BITS = 12; // mean differing bits for "same audio"; unrelated is ~16
const SMOOTH = 32;
const MAX_GAP = Math.floor(4 / HOP_SECONDS); // a few noisy seconds inside the theme
const MAX_SLIDE = 2;

const bandEdges = () => {
    const edges = [];
    for (let i = 0; i <= BANDS; i++) edges.push(Math.ceil(300 * Math.pow(10, i / BANDS) * FRAME / RATE - 1e-9));
    return edges;
};

// Power of the bins of one real frame (radix-2 FFT, in place).
const createSpectrum = () => {
    const re = new Float32Array(FRAME);
    const im = new Float32Array(FRAME);
    const cos = new Float32Array(FRAME / 2);
    const sin = new Float32Array(FRAME / 2);
    const hann = new Float32Array(FRAME);
    const order = new Uint16Array(FRAME);
    const bits = Math.log2(FRAME);
    for (let i = 0; i < FRAME; i++) {
        hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FRAME - 1));
        for (let b = 0; b < bits; b++) if (i & (1 << b)) order[i] |= 1 << (bits - 1 - b);
        if (i < FRAME / 2) {
            cos[i] = Math.cos(2 * Math.PI * i / FRAME);
            sin[i] = -Math.sin(2 * Math.PI * i / FRAME);
        }
    }
    return (samples, at) => {
        for (let i = 0; i < FRAME; i++) {
            re[i] = samples[at + order[i]] * hann[order[i]];
            im[i] = 0;
        }
        for (let half = 1; half < FRAME; half *= 2) {
            const step = FRAME / (2 * half);
            for (let start = 0; start < FRAME; start += 2 * half) {
                for (let k = 0; k < half; k++) {
                    const a = start + k;
                    const b = a + half;
                    const c = cos[k * step];
                    const s = sin[k * step];
                    const tr = re[b] * c - im[b] * s;
                    const ti = re[b] * s + im[b] * c;
                    re[b] = re[a] - tr;
                    im[b] = im[a] - ti;
                    re[a] += tr;
                    im[a] += ti;
                }
            }
        }
        return (bin) => re[bin] * re[bin] + im[bin] * im[bin];
    };
};

// Takes the sound in pieces: hash(samples, from, count) gives one hash per hop
// of `count` frames starting at `from`, going on from the frame before.
const createHasher = () => {
    const spectrum = createSpectrum();
    const edges = bandEdges();
    let previous = null;
    return (samples, frames) => {
        const hashes = [];
        for (let f = 0; f < frames; f++) {
            const power = spectrum(samples, f * HOP);
            const energies = new Float32Array(BANDS);
            for (let b = 0; b < BANDS; b++) {
                let sum = 0;
                for (let bin = edges[b]; bin < edges[b + 1]; bin++) sum += power(bin);
                energies[b] = Math.log1p(sum);
            }
            const diff = new Float32Array(BANDS - 1);
            for (let b = 0; b < BANDS - 1; b++) diff[b] = energies[b] - energies[b + 1];
            if (previous !== null) {
                let hash = 0;
                for (let b = 0; b < BANDS - 1; b++) if (diff[b] - previous[b] > 0) hash |= 1 << b;
                hashes.push(hash >>> 0);
            }
            previous = diff;
        }
        return hashes;
    };
};

const differing = (a, b) => {
    let v = a ^ b;
    v -= (v >>> 1) & 0x55555555;
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

// Where two fingerprints sound the same at one distance from each other, for
// at least SMOOTH frames: [{ lag, from, to }] in frames of `a` (b = a - lag).
// Only the frames of `a` from `start` on are looked at.
const runsOf = (a, b, start) => {
    const limit = MATCH_BITS * SMOOTH;
    const errors = new Uint8Array(Math.min(a.length, b.length));
    const runs = [];
    for (let lag = start + SMOOTH - b.length; lag <= a.length - SMOOTH; lag++) {
        const a0 = Math.max(start, lag);
        const b0 = a0 - lag;
        const length = Math.min(a.length - a0, b.length - b0);
        let sum = 0;
        let run = null;
        for (let i = 0; i < length; i++) {
            errors[i] = differing(a[a0 + i], b[b0 + i]);
            sum += errors[i];
            if (i >= SMOOTH) sum -= errors[i - SMOOTH];
            if (i < SMOOTH - 1 || sum >= limit) continue;
            // The window that ends here.
            const from = a0 + i - SMOOTH + 1;
            if (run !== null && from <= run.to) run.to = a0 + i + 1;
            else runs.push(run = { lag, from, to: a0 + i + 1 });
        }
    }
    return runs;
};

// Longest stretch in common, { a, b, length } in frames; null when no longer
// than `least`. One copy of the theme may run 1 % faster than the other (seen
// between two episodes of a season), so the distance may slide on the way.
const stretchOf = (runs, least) => {
    const chains = [];
    let best = null;
    runs.sort((x, y) => x.from - y.from).forEach((run) => {
        let chain = null;
        for (let i = chains.length - 1; i >= 0; i--) {
            const other = chains[i];
            const slide = Math.abs(run.lag - other.lag);
            const near = run.from <= other.to + (slide === 0 ? MAX_GAP : 0);
            if (slide <= MAX_SLIDE && near && (chain === null || other.to - other.from > chain.to - chain.from)) chain = other;
        }
        if (chain === null) chains.push(chain = { from: run.from, to: run.to, lag: run.lag, first: run.lag });
        else if (run.to > chain.to) {
            chain.to = run.to;
            chain.lag = run.lag;
        }
        const length = chain.to - chain.from;
        if (length >= least && (best === null || length > best.length)) best = { a: chain.from, b: chain.from - chain.first, length };
    });
    if (best === null || best.length * HOP_SECONDS > MAX_SECONDS) return null;
    // The windows at both ends are half outside of it.
    return { a: best.a + SMOOTH / 2, b: best.b + SMOOTH / 2, length: best.length - SMOOTH };
};

const LEAST = Math.floor(MIN_SECONDS / HOP_SECONDS);
const commonStretch = (a, b, least = LEAST) => stretchOf(runsOf(a, b, 0), least);

// The same for a fingerprint `a` that grows: each call looks at what is new.
const createComparer = (b, least = LEAST) => {
    const runs = [];
    let done = 0;
    return (a) => {
        runsOf(a, b, Math.max(0, done - SMOOTH)).forEach((run) => runs.push(run));
        done = a.length;
        return stretchOf(runs, least);
    };
};

// Where the theme of the season starts in a growing fingerprint, once half of
// it was heard; -1 while it is not there.
const createLocator = (theme) => {
    const compare = createComparer(theme, Math.floor(theme.length / 2));
    return (print) => {
        const found = compare(print);
        return found === null ? -1 : Math.max(0, found.a - found.b);
    };
};

module.exports = { RATE, FRAME, HOP, HOP_SECONDS, createHasher, commonStretch, createComparer, createLocator };
