// The core writes the progress of a film down every 3 minutes, and when it is
// told that the film plays or pauses. An app closed before that (the TV turned
// off, or out of memory) left the film out of Continue watching. It is told
// again soon after the start, and every minute where webOS closes the app.
const { SMALL_TV } = require('../common/smallTv');

const FIRST_MS = 10000;
const AGAIN_MS = 60000;

// Asked at every step of the position; true when it is time to save.
const createProgressSaver = ({ now = Date.now, again = SMALL_TV } = {}) => {
    let started = null;
    let saved = null;
    return (paused) => {
        // The core saved it by itself; what counts is film played since then.
        if (paused !== false) {
            started = null;
            return false;
        }
        if (started === null) started = now();
        const due = saved === null ? now() - started >= FIRST_MS : again && now() - Math.max(saved, started) >= AGAIN_MS;
        if (due) saved = now();
        return due;
    };
};

module.exports = { createProgressSaver };
