const { FRAME, HOP, HOP_SECONDS, RATE, commonStretch, createComparer, createHasher, createLocator } = require('../src/intro/fingerprint');
const { readSeason, saveSeason } = require('../src/intro/seasons');
const { fromIntroDb } = require('../src/player/skipSegments');

const random = (seed) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
};

// Notes of a quarter of a second, a few at a time: neither silence nor hiss.
const music = (seconds, seed) => {
    const next = random(seed);
    const samples = new Float32Array(Math.round(seconds * RATE));
    for (let at = 0; at < samples.length; at += RATE / 4) {
        const notes = [0, 1, 2, 3, 4].map(() => 300 + 2600 * next());
        for (let i = at; i < Math.min(samples.length, at + RATE / 4); i++) {
            notes.forEach((hz) => { samples[i] += 0.15 * Math.sin(2 * Math.PI * hz * i / RATE); });
        }
    }
    return samples;
};

const episode = (before, theme, after, seed) => {
    const parts = [music(before, seed), theme, music(after, seed + 1)];
    const samples = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    parts.forEach((part) => { samples.set(part, at); at += part.length; });
    const noise = random(seed + 2);
    return samples.map((value) => value + 0.01 * (noise() - 0.5));
};

const print = (samples) => Uint32Array.from(createHasher()(samples, Math.floor((samples.length - FRAME) / HOP) + 1));

describe('the intro by its sound', () => {
    const theme = music(30, 7);
    const first = print(episode(41.3, theme, 40, 100));
    const second = print(episode(12.7, theme, 50, 200));

    it('is what two episodes have in common', () => {
        const { a, b, length } = commonStretch(first, second);
        expect(Math.abs(a * HOP_SECONDS - 41.3)).toBeLessThan(1.5);
        expect(Math.abs(b * HOP_SECONDS - 12.7)).toBeLessThan(1.5);
        expect(Math.abs((a + length) * HOP_SECONDS - 71.3)).toBeLessThan(1.5);
        expect(commonStretch(first, print(music(90, 900)))).toBeNull();
    });

    it('is found in the next episode once the theme is known', () => {
        const { a, length } = commonStretch(first, second);
        const at = createLocator(first.slice(a, a + length))(second);
        expect(Math.abs(at * HOP_SECONDS - 12.7)).toBeLessThan(1.5);
        expect(createLocator(first.slice(a, a + length))(print(music(90, 901)))).toBe(-1);
    });

    it('is found when one copy of the theme runs 1 % faster, and as it comes', () => {
        // The same notes, each 1 % shorter.
        const faster = new Float32Array(Math.floor(theme.length / 1.012)).map((_, i) => theme[Math.floor(i * 1.012)]);
        const third = print(episode(20, faster, 40, 300));
        const compare = createComparer(first);
        const results = [400, 700, 900, third.length].map((heard) => compare(third.subarray(0, heard)));
        expect(results[0]).toBeNull();
        const { a, length } = results[3];
        expect(Math.abs(a * HOP_SECONDS - 20)).toBeLessThan(1.5);
        expect(Math.abs((a + length) * HOP_SECONDS - 20 - faster.length / RATE)).toBeLessThan(1.5);
    });

    it('hashes the same in pieces', () => {
        const samples = music(20, 3);
        const hash = createHasher();
        const pieces = hash(samples, 100).concat(hash(samples.subarray(100 * HOP), 50));
        expect(pieces).toEqual(Array.from(print(samples).slice(0, 149)));
    });

    it('is remembered per season', () => {
        const key = { imdb: 'tt1', season: 2, episode: 3 };
        saveSeason(key, { theme: null, heard: { episode: 3, print: first }, found: { 3: { start: 1, end: 2, duration: 3 } } });
        const saved = readSeason({ ...key, episode: 4 });
        expect(Array.from(saved.heard.print)).toEqual(Array.from(first));
        expect(saved.found[3].end).toBe(2);
        expect(readSeason({ ...key, season: 1 }).heard).toBeNull();
    });

    it('comes from IntroDB when somebody sent it there', () => {
        expect(fromIntroDb({ intro: { start_ms: 314500, end_ms: 331000, confidence: 1 }, recap: null }))
            .toEqual([{ type: 'intro', start: 314500, end: 331000, source: 'introdb', confidence: 1 }]);
        expect(fromIntroDb(null)).toEqual([]);
    });
});
