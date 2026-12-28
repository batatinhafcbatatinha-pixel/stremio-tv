const { seasonalId } = require('../src/themes/season');

const on = (year, month, day) => seasonalId(new Date(year, month - 1, day));

describe('season of the themes', () => {
    it('follows the dates of the web app', () => {
        expect(on(2026, 11, 24)).toBeNull();
        expect(on(2026, 11, 25)).toBe('christmas');
        expect(on(2026, 12, 28)).toBe('christmas');
        expect(on(2026, 12, 29)).toBe('newyear');
        expect(on(2027, 1, 5)).toBe('newyear');
        expect(on(2027, 1, 6)).toBeNull();
        expect(on(2027, 2, 14)).toBe('valentine');
        expect(on(2027, 6, 20)).toBe('solstice');
        expect(on(2027, 10, 31)).toBe('halloween');
    });

    it('finds both Easters', () => {
        // Western: 28 March 2027. Orthodox: 2 May 2027.
        expect(on(2027, 3, 20)).toBeNull();
        expect(on(2027, 3, 21)).toBe('easter');
        expect(on(2027, 3, 29)).toBe('easter');
        expect(on(2027, 4, 15)).toBeNull();
        expect(on(2027, 5, 2)).toBe('easter');
    });
});
