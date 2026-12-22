// Unattended subtitle timing from a few sampled speech windows.
//
// Each window votes for the shift that best lines the captions up with the
// speech in it. A subtitle is accepted only when several windows agree on
// the same shift: windows of an unrelated subtitle (another film, another
// episode) peak at random shifts and never agree. Groups of agreeing windows
// at different shifts, in time order, are releases with a different cut
// (scenes added or removed): each group keeps its own shift and the cut goes
// to the longest pause between them. The frame rate conversion is the scale
// under which most windows agree.

const BIN_MS = 20;
const SCALES = [1, 25 / 23.976, 23.976 / 25, 24 / 23.976, 23.976 / 24, 25 / 24, 24 / 25];

const DEFAULTS = {
    rangeMs: 150000, // furthest shift a window may vote for
    coarseMs: 200,
    minCorrelation: 0.3, // a window votes only with a clear peak...
    minMargin: 0.1, // ...that stands out from the best one elsewhere
    agreeMs: 1000, // votes within this distance agree (speech detection jitters ~0.5 s)
    cutCost: 2, // votes a cut must win to be believed
    minVotes: 3, // agreeing votes needed, and at least this share of the windows:
    minShare: 0.3,
};

// Correlation of the cue mask with the speech of one window at one shift
// (bins). Overlapping cues count twice, which is rare enough not to matter.
const correlationAt = (starts, ends, prefix, n, voice, shift) => {
    let both = 0;
    let caption = 0;
    for (let i = 0; i < starts.length; i++) {
        let from = starts[i] + shift;
        let to = ends[i] + shift;
        if (to <= 0 || from >= n) continue;
        if (from < 0) from = 0;
        if (to > n) to = n;
        both += prefix[to] - prefix[from];
        caption += to - from;
    }
    if (caption > n) caption = n;
    const denominator = Math.sqrt(voice * caption * (n - voice) * (n - caption));
    return denominator > 0 ? (both * n - voice * caption) / denominator : 0;
};

// The window's vote: { shift (ms), correlation, margin } or null.
const windowVote = (cues, scale, window, config) => {
    const n = window.speech.length;
    const prefix = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + window.speech[i];
    const voice = prefix[n];
    if (voice < n * 0.05 || voice > n * 0.95) return null;
    const range = Math.round(config.rangeMs / BIN_MS);
    const origin = window.start / BIN_MS;
    const starts = [];
    const ends = [];
    for (const cue of cues) {
        const start = cue.start * scale / BIN_MS - origin;
        const end = cue.end * scale / BIN_MS - origin;
        if (end + range > 0 && start - range < n) {
            starts.push(Math.round(start));
            ends.push(Math.round(end));
        }
    }
    if (starts.length === 0) return null;
    const step = Math.max(1, Math.round(config.coarseMs / BIN_MS));
    const coarse = [];
    let best = -Infinity;
    let bestShift = 0;
    for (let shift = -range; shift <= range; shift += step) {
        const value = correlationAt(starts, ends, prefix, n, voice, shift);
        coarse.push(shift, value);
        if (value > best) {
            best = value;
            bestShift = shift;
        }
    }
    for (let shift = bestShift - step + 1; shift < bestShift + step; shift++) {
        const value = correlationAt(starts, ends, prefix, n, voice, shift);
        if (value > best) {
            best = value;
            bestShift = shift;
        }
    }
    let second = 0;
    const exclusion = Math.round(2000 / BIN_MS);
    for (let i = 0; i < coarse.length; i += 2) {
        if (Math.abs(coarse[i] - bestShift) > exclusion && coarse[i + 1] > second) second = coarse[i + 1];
    }
    const margin = best - second;
    if (best < config.minCorrelation || margin < config.minMargin) return null;
    return { shift: bestShift * BIN_MS, correlation: best, margin };
};

// Votes in time order -> groups of agreeing neighbours. A lone vote between
// agreeing ones, or one agreeing with nobody, is noise.
const groupVotes = (votes, agreeMs) => {
    const groups = [];
    for (const vote of votes) {
        const last = groups[groups.length - 1];
        if (last && Math.abs(vote.shift - last.shift) <= agreeMs) {
            last.votes.push(vote);
            const shifts = last.votes.map((item) => item.shift).sort((a, b) => a - b);
            last.shift = shifts[Math.floor(shifts.length / 2)];
        } else {
            groups.push({ shift: vote.shift, votes: [vote] });
        }
    }
    let kept = groups.filter((group) => group.votes.length >= 2);
    // A noise vote splits a group in two: join them back.
    kept = kept.reduce((merged, group) => {
        const last = merged[merged.length - 1];
        if (last && Math.abs(last.shift - group.shift) <= agreeMs) {
            last.votes = last.votes.concat(group.votes);
        } else {
            merged.push({ ...group });
        }
        return merged;
    }, []);
    return kept;
};

// The timing of a subtitle: { scale, segments: [{ from, to, shift }] } in
// video time, or null when the windows do not agree.
const solveTiming = (cues, windows, options = {}) => {
    const config = { ...DEFAULTS, ...options };
    // A few minutes in a row cannot tell 24 from 23.976 fps (0.2 s in 3
    // minutes): there the frame rate stays unless another fits clearly better.
    const span = windows.length ? windows[windows.length - 1].start - windows[0].start : 0;
    const lead = span < 600000 ? 1.03 : 1;
    let best = null;
    for (const scale of config.scales || SCALES) {
        const votes = [];
        for (const window of windows) {
            const vote = windowVote(cues, scale, window, config);
            if (vote) votes.push({ ...vote, time: window.start, end: window.start + window.speech.length * BIN_MS });
        }
        const groups = groupVotes(votes, config.agreeMs);
        const support = groups.reduce((sum, group) => sum + group.votes.length, 0);
        const quality = groups.reduce((sum, group) => sum + group.votes.reduce((total, vote) => total + vote.correlation, 0), 0);
        // A wrong scale shows up as a slow drift that groups into many cuts.
        const merit = support - config.cutCost * Math.max(0, groups.length - 1);
        if (best === null || merit > best.merit || (merit === best.merit && quality > best.quality * lead)) {
            best = { scale, groups, support, quality, merit };
        }
    }
    if (best === null || best.support < Math.max(config.minVotes, Math.ceil(windows.length * config.minShare))) return null;
    return {
        scale: best.scale,
        support: best.support,
        score: best.quality / windows.length,
        groups: best.groups.map((group) => ({ shift: group.shift, from: group.votes[0].time, to: group.votes[group.votes.length - 1].end })),
    };
};

// Moves the cues: each group's shift, cut at the longest pause between two
// groups. Cues that a removed scene would stack on earlier ones are dropped.
const applyTiming = (cues, timing) => {
    const placed = cues.map((cue) => ({ ...cue, start: cue.start * timing.scale, end: cue.end * timing.scale }));
    const groups = timing.groups;
    const shiftOf = new Array(placed.length).fill(groups[0].shift);
    let index = 0;
    for (let g = 1; g < groups.length; g++) {
        const left = groups[g - 1];
        const right = groups[g];
        // Cues between the last window agreeing with the left group and the
        // first one agreeing with the right group, in the left group's time.
        while (index < placed.length && placed[index].start + left.shift < left.to) index += 1;
        let first = index;
        let last = index;
        while (last < placed.length && placed[last].start + right.shift < right.from) last += 1;
        let cut = first;
        let longest = -1;
        for (let i = Math.max(first, 1); i <= last && i < placed.length; i++) {
            const pause = placed[i].start - placed[i - 1].end;
            if (pause > longest) {
                longest = pause;
                cut = i;
            }
        }
        for (let i = cut; i < placed.length; i++) shiftOf[i] = right.shift;
        index = Math.max(cut, last);
    }
    const result = [];
    let lastEnd = -Infinity;
    placed.forEach((cue, i) => {
        const start = cue.start + shiftOf[i];
        const end = cue.end + shiftOf[i];
        if (end <= 0 || start < lastEnd - 500) return;
        result.push({ ...cue, start: Math.max(0, start), end });
        lastEnd = end;
    });
    return result;
};

module.exports = { solveTiming, applyTiming, windowVote, groupVotes, SCALES, DEFAULTS };
