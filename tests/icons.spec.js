const { allIcons, usedNames } = require('../scripts/icons-subset');
const subset = require('../src/vendor/icons.json');

describe('icon subset', () => {
    it('has every icon the code names (run node scripts/icons-subset.js)', () => {
        const missing = usedNames(allIcons()).filter((name) => !subset[name]);
        expect(missing).toEqual([]);
    });
});
