const { parseSubtitles, toVtt } = require('./cues');
const { alignCues, applyAlignment, DEFAULT_BIN_MS } = require('./align');

// Correlate dialogue with speech AND silence. Speech overlap alone also
// rewards unrelated captions during continuous narration.
const correlation = (cues, { start, speech }) => {
    const n = speech.length;
    const mask = new Uint8Array(n);
    for (const cue of cues) {
        const from = Math.max(0, Math.round((cue.start - start) / DEFAULT_BIN_MS));
        const to = Math.min(n, Math.round((cue.end - start) / DEFAULT_BIN_MS));
        if (to > from) mask.fill(1, from, to);
    }
    let voice = 0;
    let caption = 0;
    let both = 0;
    for (let i = 0; i < n; i++) {
        voice += speech[i];
        caption += mask[i];
        both += speech[i] * mask[i];
    }
    const denominator = Math.sqrt(voice * caption * (n - voice) * (n - caption));
    return denominator ? (both * n - voice * caption) / denominator : 0;
};

const evaluate = (text, { reference, windows, durationMs }) => {
    const cues = parseSubtitles(text);
    if (cues.length < 10) return null;
    // Sparse samples cannot establish where a scene was cut. Require a
    // single timing transform across the file for unattended correction.
    const alignment = alignCues(reference, cues, { maxShiftMs: 60000, chunkMs: Infinity, chunkMaxCues: Infinity, localRangeMs: 0 });
    if (!alignment) return null;
    const corrected = applyAlignment(cues, {
        scale: alignment.scale,
        chunks: [{ from: 0, to: cues.length, offset: alignment.offset }],
    });
    const scores = windows.map((window) => correlation(corrected, window));
    const score = scores.reduce((sum, value) => sum + value, 0) / scores.length;
    if (scores.some((value) => value < -0.1) || alignment.match < 0.5 || alignment.confidence < 0.25 ||
        scores.filter((value) => value > 0.18).length < Math.max(2, Math.ceil(scores.length * 2 / 3)) || !(score >= 0.2) ||
        corrected.filter((cue) => cue.start > durationMs).length >= 3) return null;
    return { score, offset: alignment.offset, scale: alignment.scale, content: toVtt(corrected.filter((cue) => cue.start < durationMs)) };
};

module.exports = { evaluate, correlation };
