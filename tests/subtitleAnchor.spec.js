const { findAnchor } = require('../src/player/subtitleSync/anchor');
const { evaluateBeside } = require('../src/player/subtitleSync/auto');

// Lines of dialogue at irregular times, the same for the same seed.
const talk = (seed, count = 500) => {
    let state = seed;
    const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const cues = [];
    let at = 5000;
    for (let i = 0; i < count; i++) {
        at += 400 + next() * 5000;
        const end = at + 700 + next() * 2500;
        cues.push({ start: Math.round(at), end: Math.round(end), text: `line ${i}` });
        at = end;
    }
    return cues;
};
const moved = (cues, shift) => cues.map((cue) => ({ ...cue, start: cue.start + shift, end: cue.end + shift }));
const hear = (cues, start) => ({ start, speech: Uint8Array.from({ length: 1500 }, (_, i) => {
    const time = start + i * 20;
    return cues.some((cue) => cue.start <= time && cue.end > time) ? 1 : 0;
}) });
const time = (ms) => new Date(ms).toISOString().slice(11, 23).replace('.', ',');
const srt = (cues) => cues.map((cue, i) => `${i + 1}\n${time(cue.start)} --> ${time(cue.end)}\n${cue.text}\n`).join('\n');

describe('subtitle anchor', () => {
    const film = talk(7);
    const duration = film[film.length - 1].end + 60000;
    const windows = [hear(film, 300000), hear(film, 400000)];

    it('places the others from two stretches', () => {
        const anchor = findAnchor([moved(film, 8000), moved(film, -3000)], windows, duration);
        expect(anchor).not.toBe(null);
        const result = evaluateBeside(srt(moved(film, 21000)), anchor, duration);
        expect(Math.abs(result.offset + 21000)).toBeLessThan(300);
    });

    it('refuses subtitles of another episode', () => {
        const others = [talk(11), talk(23), talk(31)];
        expect(findAnchor(others, windows, duration)).toBe(null);
        const anchor = findAnchor([film], windows, duration);
        others.forEach((cues) => expect(evaluateBeside(srt(cues), anchor, duration)).toBe(null));
    });

    it('needs more than one stretch', () => {
        expect(findAnchor([film], windows.slice(0, 1), duration)).toBe(null);
    });
});
