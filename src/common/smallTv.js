// LG webOS 4 (2018-2019, Chrome 53). Pictures decoded in a worker
// (common/decoded.js) end the app there after a few rows, so the browser
// draws them itself.
const { chromeVersion } = require('../lazyWasm');

const isSmallTv = (userAgent) => {
    const chrome = chromeVersion(userAgent);
    return /Web0S/.test(userAgent || '') && chrome !== null && chrome < 68;
};

module.exports = { isSmallTv, SMALL_TV: typeof navigator !== 'undefined' && isSmallTv(navigator.userAgent) };
