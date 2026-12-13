// Advanced playback controls (from the web player): speeds, A-B repeat,
// frame stepping.
// Times are in milliseconds, like the video state.

const PLAYBACK_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const MIN_AB_LENGTH = 500;
const DEFAULT_FPS = 24;

const AB_OFF = Object.freeze({ a: null, b: null });

// B (or OK on the quick menu row): set A, then B, then clear.
const markAB = (state, time) => {
    if (typeof time !== 'number' || !isFinite(time)) {
        return state;
    }
    if (state.a === null) {
        return { a: time, b: null };
    }
    if (state.b === null) {
        return time - state.a >= MIN_AB_LENGTH ? { a: state.a, b: time } : AB_OFF;
    }
    return AB_OFF;
};

// Where to jump back to, or null to keep playing.
const abLoopTarget = (state, time) => {
    if (state.a === null || state.b === null || typeof time !== 'number') {
        return null;
    }
    return time >= state.b || time < state.a - 2000 ? state.a : null;
};

// precise: with milliseconds (frame stepping).
const formatClock = (time, precise = false) => {
    const total = Math.max(0, Math.floor(time / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const seconds = String(total % 60).padStart(2, '0');
    const clock = hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
    return precise ? `${clock}.${String(Math.floor(Math.max(0, time) % 1000)).padStart(3, '0')}` : clock;
};

const abLabel = (state) => {
    if (state.a === null) return null;
    return state.b === null ? `A ${formatClock(state.a)} → …` : `${formatClock(state.a)} → ${formatClock(state.b)}`;
};

// Next/previous frame: the step is one frame at the source frame rate.
// The target is the start of that frame plus 1 ms: containers such as MKV
// store frame times rounded to the millisecond (frame 2377 at 24 fps is
// 99.042 s, not 99.0417 s), and mpv shows the frame whose interval holds the
// target, so the exact start would show the same frame again.
const FRAME_STEP_MARGIN = 1;
const frameStepTarget = (time, direction, fps) => {
    const rate = typeof fps === 'number' && fps > 0 ? fps : DEFAULT_FPS;
    const duration = 1000 / rate;
    const frame = Math.round(time / duration) + direction;
    return frame <= 0 ? 0 : frame * duration + FRAME_STEP_MARGIN;
};

export {
    PLAYBACK_SPEEDS,
    AB_OFF,
    markAB,
    abLoopTarget,
    abLabel,
    formatClock,
    frameStepTarget,
};
