// Copyright (C) 2017-2026 Smart code 203358507

const { parseSubtitles, toVtt } = require('../src/player/subtitleSync/cues');
const { referenceFromCues, referenceFromSpeech, alignCues, applyAlignment, constantDelay, DEFAULT_BIN_MS } = require('../src/player/subtitleSync/align');
const { detectSpeech } = require('../src/player/subtitleSync/vad');

// Deterministic pseudo random generator.
const rng = (seed) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
};

// Dialogue-like cues for an episode of `minutes` minutes.
const makeCues = (minutes, seed = 1) => {
    const random = rng(seed);
    const cues = [];
    let time = 5000 + random() * 5000;
    while (time < minutes * 60000) {
        const duration = 800 + random() * 4200;
        cues.push({ start: Math.round(time), end: Math.round(time + duration), text: `line ${cues.length}` });
        time += duration + 150 + Math.pow(random(), 2) * 8000;
    }
    return cues;
};

const transform = (cues, fn) => cues.map((cue) => ({ ...cue, start: fn(cue.start), end: fn(cue.end) }));

// Median absolute error between aligned cues and the truth.
const medianError = (aligned, truth) => {
    const errors = aligned.map((cue, i) => Math.abs(cue.start - truth[i].start)).sort((a, b) => a - b);
    return errors[Math.floor(errors.length / 2)];
};

describe('subtitle sync: parsing', () => {
    it('parses SRT', () => {
        const cues = parseSubtitles('1\r\n00:00:01,500 --> 00:00:03,000\r\nHello\r\nworld\r\n\r\n2\r\n00:01:02,000 --> 00:01:04,250\r\nBye\r\n');
        expect(cues).toEqual([
            { start: 1500, end: 3000, text: 'Hello\nworld' },
            { start: 62000, end: 64250, text: 'Bye' },
        ]);
    });

    it('parses VTT without hours and with settings', () => {
        const cues = parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.500 align:start\nHi\n\nNOTE comment\n\n01:00:00.000 --> 01:00:01.000\nLate\n');
        expect(cues).toEqual([
            { start: 1000, end: 2500, text: 'Hi' },
            { start: 3600000, end: 3601000, text: 'Late' },
        ]);
    });

    it('parses ASS dialogue with commas and tags', () => {
        const ass = '[Script Info]\nTitle: x\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:05.10,0:00:07.00,Default,,0,0,0,,{\\i1}Well, hello\\Nthere\n';
        expect(parseSubtitles(ass)).toEqual([{ start: 5100, end: 7000, text: 'Well, hello\nthere' }]);
    });

    it('round trips through VTT', () => {
        const cues = [{ start: 1234, end: 5678, text: 'a' }, { start: 3723004, end: 3724000, text: 'b' }];
        expect(parseSubtitles(toVtt(cues))).toEqual(cues);
    });
});

describe('subtitle sync: alignment against a subtitle', () => {
    const truth = makeCues(45, 7);
    const reference = referenceFromCues(truth);

    it('recovers a constant delay', () => {
        const target = transform(truth, (t) => t - 3400);
        const alignment = alignCues(reference, target);
        expect(alignment.scale).toBe(1);
        expect(alignment.piecewise).toBe(false);
        expect(Math.abs(constantDelay(alignment) - 3400)).toBeLessThanOrEqual(DEFAULT_BIN_MS);
        expect(medianError(applyAlignment(target, alignment), truth)).toBeLessThanOrEqual(DEFAULT_BIN_MS);
    });

    it('recovers a frame rate conversion (PAL speed-up) plus delay', () => {
        const target = transform(truth, (t) => t * 23.976 / 25 + 1500);
        const alignment = alignCues(reference, target);
        expect(alignment.scale).toBeCloseTo(25 / 23.976, 6);
        expect(constantDelay(alignment)).toBe(null);
        expect(medianError(applyAlignment(target, alignment), truth)).toBeLessThanOrEqual(60);
    });

    it('recovers different cuts (commercial break removed in the subtitle release)', () => {
        const cut = 20 * 60000;
        const target = transform(truth, (t) => t < cut ? t - 1000 : t - 1000 - 95000);
        const alignment = alignCues(reference, target);
        expect(alignment.piecewise).toBe(true);
        expect(alignment.confidence).toBeGreaterThan(0.25);
        expect(alignment.match).toBeGreaterThan(0.9);
        const aligned = applyAlignment(target, alignment);
        expect(medianError(aligned, truth)).toBeLessThanOrEqual(DEFAULT_BIN_MS);
        // Only cues around the cut may be off.
        const wrong = aligned.filter((cue, i) => Math.abs(cue.start - truth[i].start) > 500).length;
        expect(wrong / aligned.length).toBeLessThan(0.05);
    });

    it('recovers a segment missing from the video (realistic: no overlapping cues)', () => {
        const from = 15 * 60000;
        const length = 70000;
        // The subtitle release has 70 s the video does not: its cues there have no audio.
        const releaseTimes = (t) => t < from ? t + 800 : t + 800 + length;
        const target = transform(truth, releaseTimes);
        // Insert subtitle-only cues in the extra segment.
        const extra = makeCues(1, 21).map((cue, i) => ({ start: cue.start + from + 800, end: cue.end + from + 800, text: `extra ${i}` }));
        const withExtra = target.concat(extra).sort((a, b) => a.start - b.start);
        const alignment = alignCues(reference, withExtra);
        expect(alignment.piecewise).toBe(true);
        const aligned = applyAlignment(withExtra, alignment);
        const byText = new Map(truth.map((cue) => [cue.text, cue]));
        const real = aligned.filter((cue) => byText.has(cue.text));
        expect(real.length).toBe(truth.length);
        const wrong = real.filter((cue) => Math.abs(cue.start - byText.get(cue.text).start) > 500).length;
        expect(wrong / real.length).toBeLessThan(0.05);
    });

    it('leaves a synced subtitle alone', () => {
        const alignment = alignCues(reference, truth);
        expect(constantDelay(alignment)).toBe(0);
    });
});

describe('subtitle sync: alignment against sampled audio', () => {
    it('recovers the delay from speech detected in a few windows', () => {
        const truth = makeCues(44, 3);
        const random = rng(99);
        const binMs = DEFAULT_BIN_MS;
        // 6 windows of 60 s, speech = cues with jitter, plus music/noise false positives.
        const windows = [];
        for (let w = 0; w < 6; w++) {
            const start = Math.round((w + 0.5) * 44 * 60000 / 6 - 30000);
            const speech = new Uint8Array(60000 / binMs);
            truth.forEach((cue) => {
                const from = Math.round((cue.start + (random() - 0.5) * 400 - start) / binMs);
                const to = Math.round((cue.end + (random() - 0.5) * 400 - start) / binMs);
                for (let i = Math.max(0, from); i < Math.min(speech.length, to); i++) speech[i] = 1;
            });
            for (let i = 0; i < speech.length; i++) {
                if (random() < 0.08) speech[i] = 1 - speech[i];
            }
            windows.push({ start, speech });
        }
        const reference = referenceFromSpeech(windows, { binMs, durationMs: 44 * 60000 });
        const target = transform(truth, (t) => t + 2500);
        const alignment = alignCues(reference, target);
        expect(alignment.scale).toBe(1);
        expect(Math.abs(constantDelay(alignment) + 2500)).toBeLessThanOrEqual(100);
    });
});

describe('subtitle sync: voice activity detection', () => {
    it('finds bursts in noise', () => {
        const sampleRate = 16000;
        const random = rng(5);
        const samples = new Float32Array(sampleRate * 30);
        for (let i = 0; i < samples.length; i++) {
            const t = i / sampleRate;
            const talking = t % 5 >= 1 && t % 5 < 3;
            samples[i] = (random() - 0.5) * 0.01 + (talking ? 0.3 * Math.sin(2 * Math.PI * 440 * t) : 0);
        }
        const speech = detectSpeech(samples, sampleRate, { binMs: 20 });
        let agree = 0;
        for (let i = 0; i < speech.length; i++) {
            const t = i * 0.02 + 0.01;
            agree += (speech[i] === 1) === (t % 5 >= 1 && t % 5 < 3) ? 1 : 0;
        }
        expect(agree / speech.length).toBeGreaterThan(0.95);
    });
});
