import { gapInDirection, pickNext, pickAligned } from '../src/nav/geometry';

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

describe('gapInDirection', () => {
    it('measures only what lies in the direction', () => {
        const from = rect(100, 100, 50, 50);
        expect(gapInDirection(from, rect(170, 100, 50, 50), 'right')).toBe(20);
        expect(gapInDirection(from, rect(20, 100, 50, 50), 'right')).toBeNull();
        expect(gapInDirection(from, rect(100, 10, 50, 50), 'up')).toBe(40);
        expect(gapInDirection(from, rect(100, 10, 50, 50), 'down')).toBeNull();
    });

    it('accepts a scaled neighbour overlapping a little', () => {
        expect(gapInDirection(rect(0, 0, 100, 100), rect(98, 0, 100, 100), 'right')).toBe(0);
    });
});

describe('pickNext', () => {
    it('takes the next poster in a row, not the one in the row below', () => {
        const from = rect(0, 0, 100, 150);
        const rects = [rect(0, 200, 100, 150), rect(120, 0, 100, 150), rect(240, 0, 100, 150)];
        expect(pickNext(from, rects, 'right')).toBe(1);
        expect(pickNext(from, rects, 'down')).toBe(0);
        expect(pickNext(from, rects, 'left')).toBe(-1);
    });

    it('prefers the item in line over a closer one off to the side', () => {
        const from = rect(500, 0, 100, 50);
        const rects = [rect(0, 100, 100, 50), rect(480, 140, 100, 50)];
        expect(pickNext(from, rects, 'down')).toBe(1);
    });
});

describe('pickAligned', () => {
    it('enters a row on the item under the current one', () => {
        const from = rect(250, 0, 100, 50);
        const rects = [rect(0, 100, 100, 50), rect(240, 100, 100, 50), rect(480, 100, 100, 50)];
        expect(pickAligned(from, rects, 'down')).toBe(1);
    });
});
