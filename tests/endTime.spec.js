const { endOf, resumePoint, remainingOf } = require('../src/common/endTime');

const MINUTE = 60000;

describe('when a film ends', () => {
    it('is now plus what is left, at the speed it plays', () => {
        expect(endOf(null, 1000, 90 * MINUTE)).toBe(1000 + 90 * MINUTE);
        expect(endOf(null, 1000, 90 * MINUTE, 1.5)).toBe(1000 + 60 * MINUTE);
    });

    it('is not known without a length, or on a live stream', () => {
        for (const remaining of [null, undefined, NaN, Infinity, 0, -5]) expect(endOf(null, 1000, remaining)).toBe(null);
    });

    it('stays still while playing and moves on while paused or after a seek', () => {
        const first = endOf(null, 0, 90 * MINUTE);
        expect(endOf(first, 1000, 90 * MINUTE - 400)).toBe(first);
        expect(endOf(first, MINUTE, 90 * MINUTE)).toBe(first + MINUTE);
        expect(endOf(first, 1000, 80 * MINUTE)).toBe(1000 + 80 * MINUTE);
    });

    it('counts from where the video stopped', () => {
        const item = { state: { video_id: 'a', timeOffset: 30 * MINUTE, duration: 100 * MINUTE } };
        expect(remainingOf(item, 'a', 96 * MINUTE)).toBe(70 * MINUTE);
        expect(remainingOf(item, 'b', 96 * MINUTE)).toBe(96 * MINUTE);
        expect(remainingOf(null, 'a', 96 * MINUTE)).toBe(96 * MINUTE);
        expect(remainingOf(null, 'a', null)).toBe(null);
    });

    it('starts over a video that was at the end', () => {
        const item = { state: { video_id: 'a', timeOffset: 98 * MINUTE, duration: 100 * MINUTE } };
        expect(resumePoint(item, 'a')).toBe(0);
        expect(remainingOf(item, 'a', null)).toBe(100 * MINUTE);
    });
});
