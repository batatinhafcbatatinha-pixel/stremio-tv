const { solveTiming, applyTiming } = require('../src/player/subtitleSync/consensus');
const { evaluate } = require('../src/player/subtitleSync/auto');
const { expand } = require('../src/player/subtitleSync/companionSpeech');
const { toVtt, parseSubtitles } = require('../src/player/subtitleSync/cues');

const BIN = 20;
const MINUTE = 60000;

// Deterministic pseudo random numbers.
const random = (seed) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
};

// Lines of dialogue: 0.8–4 s, pauses of 0.3–4 s, over the whole film.
const dialogue = (seed, durationMs) => {
    const next = random(seed);
    const cues = [];
    let time = 5000;
    while (time < durationMs - 5000) {
        const length = 800 + next() * 3200;
        cues.push({ start: Math.round(time), end: Math.round(time + length), text: `line ${cues.length}` });
        time += length + 300 + next() * 3700;
    }
    return cues;
};

// What speech detection reports for 30 s windows: the spoken lines, with
// ragged edges and some noise (music, effects).
const windowsFor = (spoken, durationMs, count = 12, seed = 7) => {
    const next = random(seed);
    const usable = durationMs - 30000;
    return Array.from({ length: count }, (_, i) => {
        const start = Math.round(usable * (i + 0.5) / count);
        const speech = new Uint8Array(1500);
        spoken.forEach((cue) => {
            const from = Math.round((cue.start - start + (next() - 0.5) * 300) / BIN);
            const to = Math.round((cue.end - start + (next() - 0.5) * 300) / BIN);
            for (let b = Math.max(0, from); b < Math.min(1500, to); b++) speech[b] = 1;
        });
        for (let b = 0; b < 1500; b++) if (next() < 0.04) speech[b] = 1 - speech[b];
        return { start, speech };
    });
};

const DURATION = 100 * MINUTE;
const film = dialogue(1, DURATION);

const errorAt = (placed, truth) => {
    // Median distance from each line to where it is really spoken.
    const byText = new Map(truth.map((cue) => [cue.text, cue.start]));
    const errors = placed.filter((cue) => byText.has(cue.text)).map((cue) => Math.abs(cue.start - byText.get(cue.text))).sort((a, b) => a - b);
    return { median: errors[errors.length >> 1], kept: errors.length };
};

describe('subtitle consensus timing', () => {
    const windows = windowsFor(film, DURATION);

    it('moves a subtitle that is late by a constant delay', () => {
        const late = film.map((cue) => ({ ...cue, start: cue.start - 22700, end: cue.end - 22700 }));
        const timing = solveTiming(late, windows);
        expect(timing).not.toBeNull();
        expect(timing.scale).toBe(1);
        expect(timing.groups).toHaveLength(1);
        expect(Math.abs(timing.groups[0].shift - 22700)).toBeLessThanOrEqual(200);
        expect(errorAt(applyTiming(late, timing), film).median).toBeLessThanOrEqual(200);
    });

    it('undoes a frame rate conversion (PAL release)', () => {
        const pal = film.map((cue) => ({ ...cue, start: cue.start * 23.976 / 25 + 3000, end: cue.end * 23.976 / 25 + 3000 }));
        const timing = solveTiming(pal, windows);
        expect(timing).not.toBeNull();
        expect(timing.scale).toBeCloseTo(25 / 23.976, 4);
        expect(errorAt(applyTiming(pal, timing), film).median).toBeLessThanOrEqual(200);
    });

    it('follows a release with an extra scene (a different cut)', () => {
        // The subtitle comes from a cut with 95 s more at minute 40.
        const cut = 40 * MINUTE;
        const longer = film.map((cue) => (cue.start < cut ? cue : { ...cue, start: cue.start + 95000, end: cue.end + 95000 }));
        const timing = solveTiming(longer, windows);
        expect(timing).not.toBeNull();
        expect(timing.groups.map((group) => Math.round(group.shift / 1000))).toEqual([0, -95]);
        const placed = applyTiming(longer, timing);
        const { median, kept } = errorAt(placed, film);
        expect(median).toBeLessThanOrEqual(200);
        expect(kept).toBeGreaterThan(film.length * 0.95);
    });

    it('rejects the subtitle of another film', () => {
        const other = dialogue(99, DURATION);
        expect(solveTiming(other, windows)).toBeNull();
        expect(evaluate(toVtt(other), { windows, durationMs: DURATION })).toBeNull();
    });

    it('returns the moved subtitle ready to show', () => {
        const late = film.map((cue) => ({ ...cue, start: cue.start + 4000, end: cue.end + 4000 }));
        const result = evaluate(toVtt(late), { windows, durationMs: DURATION });
        expect(result).not.toBeNull();
        expect(Math.abs(result.offset + 4000)).toBeLessThanOrEqual(200);
        expect(errorAt(parseSubtitles(result.content), film).median).toBeLessThanOrEqual(200);
    });

    it('reads the speech runs sent by Subgen', () => {
        const window = expand({ start: 60000, bins: 10, runs: [[1, 3], [8, 20]] });
        expect(window.start).toBe(60000);
        expect(Array.from(window.speech)).toEqual([0, 1, 1, 0, 0, 0, 0, 0, 1, 1]);
    });
});
