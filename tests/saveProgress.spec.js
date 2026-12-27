const { createProgressSaver } = require('../src/player/saveProgress');

const play = (again, seconds, pausedAt = () => false) => {
    let clock = 0;
    const due = createProgressSaver({ now: () => clock, again });
    const saves = [];
    for (let second = 0; second <= seconds; second += 5) {
        clock = second * 1000;
        if (due(pausedAt(second))) saves.push(second);
    }
    return saves;
};

describe('progress saved before the core does', () => {
    it('is saved once, soon after the film starts', () => {
        expect(play(false, 600)).toEqual([10]);
    });

    it('is saved every minute on a TV that closes the app', () => {
        expect(play(true, 200)).toEqual([10, 70, 130, 190]);
    });

    it('is not saved while paused or before the film plays', () => {
        expect(play(true, 100, () => true)).toEqual([]);
        expect(play(true, 100, () => null)).toEqual([]);
        expect(play(true, 100, (second) => second < 50)).toEqual([60]);
    });
});
