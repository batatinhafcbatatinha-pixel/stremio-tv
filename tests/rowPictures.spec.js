const { firstPicture } = require('../src/common/rowPictures');

describe('pictures of a row', () => {
    it('keeps two behind the focus while the row scrolls', () => {
        expect(firstPicture(0, 20)).toBe(0);
        expect(firstPicture(6, 20)).toBe(4);
    });

    it('keeps the whole screen at the end of the row', () => {
        expect(firstPicture(15, 20)).toBe(10);
        expect(firstPicture(19, 20)).toBe(10);
        expect(firstPicture(5, 6)).toBe(0);
    });

    it('never holds more pictures than in the middle of the row', () => {
        for (let focus = 0; focus < 20; focus++) {
            const last = Math.min(19, focus + 8);
            expect(last - firstPicture(focus, 20) + 1).toBeLessThanOrEqual(11);
        }
    });
});
