// A first subtitle in place from little sound. In consensus.js each stretch
// votes alone and three must agree; here all stretches are weighed together,
// so two of 30 s are enough (three series recorded on the TV: 60 s of sound
// instead of 90 to 180). The other subtitles are then lined up with that one,
// text against text, without more listening.
const { SCALES, applyTiming } = require('./consensus');

const BIN_MS = 20;
const RANGE = 150000 / BIN_MS;
const STEP = 5;
const APART = 2000 / BIN_MS;
// Below these, subtitles of another episode got in too.
const MIN_CORRELATION = 0.42;
const MIN_MARGIN = 0.15;
const SURE_CORRELATION = 0.5;
const SURE_MARGIN = 0.2;
// How alike two subtitles in place must be to speak for each other.
const MIN_ALIKE = 0.5;

const runsOf = (speech) => {
    const runs = [];
    let from = -1;
    for (let i = 0; i <= speech.length; i++) {
        if (i < speech.length && speech[i]) {
            if (from < 0) from = i;
        } else if (from >= 0) {
            runs.push([from, i]);
            from = -1;
        }
    }
    return runs;
};

// Captions shown up to each bin from `start` (bins) on, `size` bins long.
const prefixOf = (cues, scale, start, size) => {
    const shown = new Uint8Array(size);
    cues.forEach((cue) => {
        const from = Math.max(0, Math.round(cue.start * scale / BIN_MS) - start);
        const to = Math.min(size, Math.round(cue.end * scale / BIN_MS) - start);
        for (let i = from; i < to; i++) shown[i] = 1;
    });
    const prefix = new Int32Array(size + 1);
    for (let i = 0; i < size; i++) prefix[i + 1] = prefix[i] + shown[i];
    return prefix;
};

const prepare = (windows) => windows.map((window) => {
    const runs = runsOf(window.speech);
    return { at: Math.round(window.start / BIN_MS), size: window.speech.length, runs, voice: runs.reduce((sum, [from, to]) => sum + to - from, 0) };
});

// The best place of the captions against all stretches at once, or null.
const placeByAll = (cues, windows) => {
    const parts = prepare(windows);
    const voice = parts.reduce((sum, part) => sum + part.voice, 0);
    const size = parts.reduce((sum, part) => sum + part.size, 0);
    if (voice === 0 || voice === size) return null;
    let best = null;
    SCALES.forEach((scale) => {
        const pieces = parts.map((part) => prefixOf(cues, scale, part.at - RANGE, part.size + 2 * RANGE));
        const alike = (shift) => {
            let both = 0;
            let caption = 0;
            parts.forEach((part, index) => {
                const prefix = pieces[index];
                const origin = RANGE - shift;
                part.runs.forEach(([from, to]) => {
                    both += prefix[origin + to] - prefix[origin + from];
                });
                caption += prefix[origin + part.size] - prefix[origin];
            });
            const spread = Math.sqrt(voice * caption * (size - voice) * (size - caption));
            return spread > 0 ? (both * size - voice * caption) / spread : 0;
        };
        const coarse = [];
        let top = { shift: 0, correlation: -1 };
        for (let shift = -RANGE; shift <= RANGE; shift += STEP) {
            const correlation = alike(shift);
            coarse.push([shift, correlation]);
            if (correlation > top.correlation) top = { shift, correlation };
        }
        // Little sound cannot tell close frame rates: the plain one stays unless
        // another fits clearly better.
        if (best !== null && top.correlation <= best.correlation * 1.03) return;
        const second = coarse.reduce((most, [shift, value]) => (Math.abs(shift - top.shift) > APART && value > most ? value : most), 0);
        const middle = top.shift;
        for (let shift = Math.max(-RANGE, middle - STEP + 1); shift < Math.min(RANGE, middle + STEP); shift++) {
            const correlation = alike(shift);
            if (correlation > top.correlation) top = { shift, correlation };
        }
        best = { scale, shift: top.shift * BIN_MS, correlation: top.correlation, margin: top.correlation - second };
    });
    return best !== null && best.correlation >= MIN_CORRELATION && best.margin >= MIN_MARGIN ? best : null;
};

// Captions in place, as if they were speech heard all along the film.
const heardFrom = (cues) => {
    const last = cues[cues.length - 1].end;
    const seconds = 60;
    const count = 16;
    const size = seconds * 1000 / BIN_MS;
    return Array.from({ length: count }, (_, i) => {
        const start = Math.round(cues[0].start + (last - cues[0].start - seconds * 1000) * i / (count - 1));
        const prefix = prefixOf(cues, 1, Math.round(start / BIN_MS), size);
        return { start, speech: Uint8Array.from({ length: size }, (_, bin) => prefix[bin + 1] - prefix[bin]) };
    });
};

const alikeInPlace = (cues, heard) => {
    let both = 0;
    let voice = 0;
    let caption = 0;
    let size = 0;
    heard.forEach(({ start, speech }) => {
        const prefix = prefixOf(cues, 1, Math.round(start / BIN_MS), speech.length);
        for (let i = 0; i < speech.length; i++) {
            const shown = prefix[i + 1] - prefix[i];
            voice += speech[i];
            caption += shown;
            both += speech[i] & shown;
        }
        size += speech.length;
    });
    const spread = Math.sqrt(voice * caption * (size - voice) * (size - caption));
    return spread > 0 ? (both * size - voice * caption) / spread : 0;
};

// From several subtitles (lists of cues) and the stretches heard so far:
// { windows } to line the others up with, or null when none is sure yet. The
// one most others confirm wins: a film comes in versions with other cuts, and
// the subtitles of the rare one fit well only for a while. With two stretches
// a second subtitle has to say the same.
const findAnchor = (subtitles, windows, durationMs = Infinity) => {
    if (windows.length < 2) return null;
    const placed = subtitles.filter((cues) => cues.length >= 10).map((cues) => {
        const place = placeByAll(cues, windows);
        return place && { ...place, cues: applyTiming(cues, { scale: place.scale, groups: [{ shift: place.shift }] }) };
    }).filter((item) => item && item.cues.length >= 10 && item.cues.filter((cue) => cue.start > durationMs).length < 3);
    placed.forEach((item) => {
        item.heard = heardFrom(item.cues);
        item.friends = placed.filter((other) => other !== item && alikeInPlace(other.cues, item.heard) >= MIN_ALIKE).length;
    });
    placed.sort((a, b) => b.friends - a.friends || b.correlation - a.correlation);
    const [best] = placed;
    if (!best) return null;
    const sure = windows.length > 2 || (best.correlation >= SURE_CORRELATION && best.margin >= SURE_MARGIN);
    return sure || best.friends > 0 ? { windows: best.heard, correlation: best.correlation, friends: best.friends } : null;
};

module.exports = { findAnchor, placeByAll };
