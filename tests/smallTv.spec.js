const { isSmallTv } = require('../src/common/smallTv');

const lg = (chrome) => `Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome}.0.2785.34 Safari/537.36 WebAppManager`;

describe('small TV', () => {
    it('is only the LG before webOS 5', () => {
        expect(isSmallTv(lg(53))).toBe(true);
        expect(isSmallTv(lg(68))).toBe(false);
        expect(isSmallTv(lg(87))).toBe(false);
        expect(isSmallTv('Mozilla/5.0 (Linux; Tizen 4.0) Chrome/56.0.2924.0 TV Safari/537.36')).toBe(false);
        expect(isSmallTv('')).toBe(false);
    });
});
