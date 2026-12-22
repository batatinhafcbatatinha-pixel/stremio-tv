const { parseSubtitles, toVtt } = require('./cues');
const { solveTiming, applyTiming } = require('./consensus');

// Unattended timing: accepted only when sampled windows agree (see
// consensus.js); the result is the subtitle moved into place, so nobody has
// to touch the delay. Null for captions of another film or episode.
const evaluate = (text, { windows, durationMs }) => {
    const cues = parseSubtitles(text);
    if (cues.length < 10 || !Array.isArray(windows) || windows.length === 0) return null;
    const timing = solveTiming(cues, windows);
    if (timing === null) return null;
    const placed = applyTiming(cues, timing);
    if (placed.filter((cue) => cue.start > durationMs).length >= 3) return null;
    return {
        score: timing.score,
        scale: timing.scale,
        offset: timing.groups[0].shift,
        cuts: timing.groups.length - 1,
        content: toVtt(placed.filter((cue) => cue.start < durationMs)),
    };
};

// The same against a subtitle already in place (anchor.js). One that needs
// many cuts belongs to another version of the film.
const evaluateBeside = (text, anchor, durationMs) => {
    const result = evaluate(text, { windows: anchor.windows, durationMs });
    return result !== null && result.cuts <= 1 ? result : null;
};

module.exports = { evaluate, evaluateBeside };
