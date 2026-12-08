// Copyright (C) 2017-2026 Smart code 203358507

// Subtitle auto-sync.
//
// A reference says, for each time bin, whether there is speech (from the
// audio of the file being played, or from a subtitle already in sync), and
// whether that bin is known at all (audio is only sampled in windows).
// The target cues are moved to best match the reference:
//   1. global: frame rate conversion (scale) + constant offset,
//   2. local: per chunk offsets, for releases with different cuts
//      (commercial breaks, recaps, intros).
//
// The score of a placement is the sum, over every target cue, of the
// mean-centered reference under it. With prefix sums each cue costs O(1),
// so brute force over all shifts is fast enough even on a TV.

const DEFAULT_BIN_MS = 20;

const FRAME_RATE_SCALES = [
    1,
    25 / 23.976,
    23.976 / 25,
    24 / 23.976,
    23.976 / 24,
    25 / 24,
    24 / 25,
];

const DEFAULTS = {
    maxShiftMs: 300000,
    coarseStepMs: 100,
    chunkMs: 120000,
    chunkMaxCues: 40,
    localRangeMs: 150000,
    minChunkGain: 0.15,
    minChunkCoverage: 0.3,
    minConfidence: 0.1,
};

// ---------------------------------------------------------------------------
// References

const createReference = ({ binMs = DEFAULT_BIN_MS, length, fill }) => {
    const values = new Float32Array(length);
    const mask = new Uint8Array(length);
    fill(values, mask);
    let sum = 0;
    let count = 0;
    for (let i = 0; i < length; i++) {
        if (mask[i]) {
            sum += values[i];
            count += 1;
        }
    }
    const mean = count > 0 ? sum / count : 0;
    const centered = new Float64Array(length + 1);
    const raw = new Float64Array(length + 1);
    const known = new Float64Array(length + 1);
    for (let i = 0; i < length; i++) {
        centered[i + 1] = centered[i] + (mask[i] ? values[i] - mean : 0);
        raw[i + 1] = raw[i] + (mask[i] ? values[i] : 0);
        known[i + 1] = known[i] + mask[i];
    }
    return { binMs, length, mean, knownBins: count, prefix: { centered, raw, known } };
};

// Reference from cues already in sync (another subtitle, embedded track...).
const referenceFromCues = (cues, { binMs = DEFAULT_BIN_MS, durationMs = null, paddingMs = 600000 } = {}) => {
    const lastEnd = cues.reduce((max, cue) => Math.max(max, cue.end), 0);
    const total = Math.max(durationMs || 0, lastEnd + paddingMs);
    const length = Math.ceil(total / binMs);
    return createReference({
        binMs,
        length,
        fill: (values, mask) => {
            mask.fill(1);
            cues.forEach((cue) => {
                const from = Math.max(0, Math.floor(cue.start / binMs));
                const to = Math.min(length, Math.ceil(cue.end / binMs));
                for (let i = from; i < to; i++) {
                    values[i] = 1;
                }
            });
        },
    });
};

// Reference from speech detected in sampled audio windows.
// windows: [{ start: ms, speech: ArrayLike<number> (0..1 per bin) }]
const referenceFromSpeech = (windows, { binMs = DEFAULT_BIN_MS, durationMs }) => {
    const windowsEnd = windows.reduce((max, window) => Math.max(max, window.start + window.speech.length * binMs), 0);
    const length = Math.ceil(Math.max(durationMs || 0, windowsEnd) / binMs) + 1;
    return createReference({
        binMs,
        length,
        fill: (values, mask) => {
            windows.forEach((window) => {
                const offset = Math.round(window.start / binMs);
                for (let i = 0; i < window.speech.length; i++) {
                    const bin = offset + i;
                    if (bin >= 0 && bin < length) {
                        values[bin] = window.speech[i];
                        mask[bin] = 1;
                    }
                }
            });
        },
    });
};

// ---------------------------------------------------------------------------
// Scoring (everything in bins: integer math in the hot loops)

// Cue start/end bins after scaling, computed once per scale.
const placeCues = (cues, scale, binMs) => {
    const starts = new Int32Array(cues.length);
    const ends = new Int32Array(cues.length);
    for (let i = 0; i < cues.length; i++) {
        starts[i] = Math.round(cues[i].start * scale / binMs);
        ends[i] = Math.round(cues[i].end * scale / binMs);
    }
    return { scale, starts, ends };
};

const clampBin = (bin, length) => bin < 0 ? 0 : bin > length ? length : bin;

const cueSum = (prefix, length, placed, index, shift) => {
    const from = clampBin(placed.starts[index] + shift, length);
    const to = clampBin(placed.ends[index] + shift, length);
    return to > from ? prefix[to] - prefix[from] : 0;
};

const scoreShift = (reference, placed, shift, from, to) => {
    const prefix = reference.prefix.centered;
    const length = reference.length;
    const starts = placed.starts;
    const ends = placed.ends;
    let score = 0;
    for (let i = from; i < to; i++) {
        const a = clampBin(starts[i] + shift, length);
        const b = clampBin(ends[i] + shift, length);
        if (b > a) {
            score += prefix[b] - prefix[a];
        }
    }
    return score;
};

// How much of the placed cues falls on known bins, and how much of that on speech.
const placementStats = (reference, placed, shift, from, to) => {
    let total = 0;
    let known = 0;
    let speech = 0;
    for (let i = from; i < to; i++) {
        total += Math.max(0, placed.ends[i] - placed.starts[i]);
        known += cueSum(reference.prefix.known, reference.length, placed, i, shift);
        speech += cueSum(reference.prefix.raw, reference.length, placed, i, shift);
    }
    return {
        coverage: total > 0 ? known / total : 0,
        match: known > 0 ? speech / known : 0,
    };
};

// Best shift (bins) in [center - range, center + range], coarse then fine.
const searchShift = (reference, placed, center, range, coarseStep, from, to) => {
    let best = { shift: center, score: -Infinity };
    const coarse = [];
    for (let shift = center - range; shift <= center + range; shift += coarseStep) {
        const score = scoreShift(reference, placed, shift, from, to);
        coarse.push(shift, score);
        if (score > best.score) {
            best = { shift, score };
        }
    }
    const coarseBest = best.shift;
    for (let shift = coarseBest - coarseStep + 1; shift < coarseBest + coarseStep; shift++) {
        const score = scoreShift(reference, placed, shift, from, to);
        if (score > best.score) {
            best = { shift, score };
        }
    }
    // Confidence: how much the best peak stands out from the best one elsewhere.
    const exclusion = Math.max(Math.round(2000 / reference.binMs), coarseStep * 5);
    let second = -Infinity;
    for (let i = 0; i < coarse.length; i += 2) {
        if (Math.abs(coarse[i] - best.shift) > exclusion && coarse[i + 1] > second) {
            second = coarse[i + 1];
        }
    }
    const confidence = best.score > 0 ?
        Number.isFinite(second) ? Math.max(0, (best.score - Math.max(second, 0)) / best.score) : 1
        :
        0;
    return { ...best, confidence };
};

// ---------------------------------------------------------------------------
// Alignment

const splitChunks = (cues, chunkMs, chunkMaxCues) => {
    const chunks = [];
    let from = 0;
    for (let i = 1; i <= cues.length; i++) {
        if (i === cues.length || cues[i].start - cues[from].start > chunkMs || i - from >= chunkMaxCues) {
            chunks.push({ from, to: i });
            from = i;
        }
    }
    return chunks;
};

const median = (values) => {
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
};

// Where two neighbouring chunks disagree, move the boundary to the cue that
// best explains the switch (the cut is rarely on a chunk boundary).
const refineBoundaries = (reference, placed, chunks) => {
    const prefix = reference.prefix.centered;
    for (let c = 0; c < chunks.length - 1; c++) {
        const left = chunks[c];
        const right = chunks[c + 1];
        if (left.shift === right.shift) {
            continue;
        }
        const from = left.from;
        const to = right.to;
        // total(split) = sum(left shift on [from, split)) + sum(right shift on [split, to))
        let rightTotal = 0;
        for (let i = from; i < to; i++) {
            rightTotal += cueSum(prefix, reference.length, placed, i, right.shift);
        }
        let bestSplit = from;
        let bestTotal = rightTotal;
        let leftSum = 0;
        let rightSum = rightTotal;
        for (let split = from + 1; split <= to; split++) {
            leftSum += cueSum(prefix, reference.length, placed, split - 1, left.shift);
            rightSum -= cueSum(prefix, reference.length, placed, split - 1, right.shift);
            if (leftSum + rightSum > bestTotal) {
                bestTotal = leftSum + rightSum;
                bestSplit = split;
            }
        }
        left.to = bestSplit;
        right.from = bestSplit;
    }
    return chunks.filter((chunk) => chunk.to > chunk.from);
};

const alignCues = (reference, cues, options = {}) => {
    const config = { ...DEFAULTS, ...options };
    const scales = Array.isArray(options.scales) ? options.scales : FRAME_RATE_SCALES;
    if (!Array.isArray(cues) || cues.length === 0 || reference.knownBins === 0) {
        return null;
    }
    const binMs = reference.binMs;
    const toBins = (ms) => Math.max(1, Math.round(ms / binMs));
    const coarseStep = toBins(config.coarseStepMs);

    // 1. Global: scale + offset.
    let global = null;
    scales.forEach((scale) => {
        const placed = placeCues(cues, scale, binMs);
        const result = searchShift(reference, placed, 0, toBins(config.maxShiftMs), coarseStep, 0, cues.length);
        if (global === null || result.score > global.score) {
            global = { placed, ...result };
        }
    });
    if (global === null || !(global.score > 0)) {
        return null;
    }
    const placed = global.placed;

    // 2. Local: per chunk offsets around the global one.
    let chunks = splitChunks(cues, config.chunkMs, config.chunkMaxCues).map((chunk) => {
        const base = scoreShift(reference, placed, global.shift, chunk.from, chunk.to);
        const local = searchShift(reference, placed, global.shift, toBins(config.localRangeMs), coarseStep, chunk.from, chunk.to);
        // Evidence must exist where the chunk is now and where it would go.
        const here = placementStats(reference, placed, global.shift, chunk.from, chunk.to);
        const there = placementStats(reference, placed, local.shift, chunk.from, chunk.to);
        const informative = here.coverage >= config.minChunkCoverage && there.coverage >= config.minChunkCoverage && local.score > 0;
        const gain = local.score > 0 ? (local.score - base) / local.score : 0;
        const moved = informative && local.confidence >= config.minConfidence && gain >= config.minChunkGain;
        const close = Math.abs(local.shift - global.shift) <= toBins(1000);
        return {
            ...chunk,
            confidence: informative ? local.confidence : null,
            // No evidence (audio not sampled there): decided by the neighbours below.
            // Evidence for another offset, but not strong enough: trust the neighbours.
            shift: !informative ? null : moved || close ? local.shift : base >= 0.9 * local.score ? global.shift : null,
        };
    });

    // Chunks without evidence follow their neighbours.
    const known = chunks.map((chunk) => chunk.shift);
    chunks.forEach((chunk, index) => {
        if (chunk.shift !== null) {
            return;
        }
        let previous = null;
        for (let i = index - 1; i >= 0 && previous === null; i--) previous = known[i];
        let next = null;
        for (let i = index + 1; i < chunks.length && next === null; i++) next = known[i];
        chunk.shift = previous !== null ? previous : next !== null ? next : global.shift;
    });

    // A single chunk disagreeing with two neighbours that agree is noise.
    for (let i = 1; i < chunks.length - 1; i++) {
        const left = chunks[i - 1].shift;
        const right = chunks[i + 1].shift;
        if (Math.abs(left - right) <= toBins(500) && Math.abs(chunks[i].shift - left) > toBins(1500)) {
            chunks[i].shift = median([left, chunks[i].shift, right]);
        }
    }

    chunks = refineBoundaries(reference, placed, chunks);

    const shifts = chunks.map((chunk) => chunk.shift);
    const piecewise = Math.max(...shifts) - Math.min(...shifts) > toBins(500);

    // Quality of the final placement (global scale + per chunk offsets).
    let finalKnown = 0;
    let finalSpeech = 0;
    let finalTotal = 0;
    let weightedConfidence = 0;
    let weight = 0;
    chunks.forEach((chunk) => {
        for (let i = chunk.from; i < chunk.to; i++) {
            finalTotal += Math.max(0, placed.ends[i] - placed.starts[i]);
            finalKnown += cueSum(reference.prefix.known, reference.length, placed, i, chunk.shift);
            finalSpeech += cueSum(reference.prefix.raw, reference.length, placed, i, chunk.shift);
        }
        if (chunk.confidence !== null && chunk.confidence !== undefined) {
            weightedConfidence += chunk.confidence * (chunk.to - chunk.from);
            weight += chunk.to - chunk.from;
        }
    });
    // A split release has two good global peaks, so the global confidence is
    // low by design: then trust the chunks.
    const confidence = piecewise && weight > 0 ?
        Math.max(global.confidence, weightedConfidence / weight)
        :
        global.confidence;
    return {
        scale: placed.scale,
        offset: global.shift * binMs,
        confidence,
        coverage: finalTotal > 0 ? finalKnown / finalTotal : 0,
        match: finalKnown > 0 ? finalSpeech / finalKnown : 0,
        piecewise,
        chunks: chunks.map(({ from, to, shift }) => ({ from, to, offset: shift * binMs })),
    };
};

const applyAlignment = (cues, alignment) => {
    const result = [];
    alignment.chunks.forEach((chunk) => {
        for (let i = chunk.from; i < chunk.to; i++) {
            const cue = cues[i];
            result.push({
                ...cue,
                start: Math.round(cue.start * alignment.scale + chunk.offset),
                end: Math.round(cue.end * alignment.scale + chunk.offset),
            });
        }
    });
    return result
        .filter((cue) => cue.end > 0)
        .sort((a, b) => a.start - b.start);
};

// The single delay the player can apply without rewriting the file, or null.
const constantDelay = (alignment) => {
    if (alignment.scale !== 1 || alignment.piecewise) {
        return null;
    }
    return median(alignment.chunks.map((chunk) => chunk.offset));
};

module.exports = {
    DEFAULT_BIN_MS,
    FRAME_RATE_SCALES,
    referenceFromCues,
    referenceFromSpeech,
    alignCues,
    applyAlignment,
    constantDelay,
};
