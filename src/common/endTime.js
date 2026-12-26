// When a film ends if it plays from now on.

// The player reports its position in steps, so the end computed from it moves
// a little each time: small moves are left out, or the minute would flicker.
const STEADY_MS = 20000;

const endOf = (previous, now, remainingMs, speed = 1) => {
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return null;
    const end = now + remainingMs / (speed > 0 ? speed : 1);
    return previous !== null && Math.abs(end - previous) < STEADY_MS ? previous : end;
};

// Where the player starts a video: where it stopped, unless it was at the end.
const resumePoint = (libraryItem, videoId) => {
    const state = libraryItem && libraryItem.state;
    if (!state || state.video_id !== videoId || !(state.timeOffset > 0)) return 0;
    return !state.duration || state.timeOffset < state.duration * 0.95 ? state.timeOffset : 0;
};

// What is left of a video not open yet: its length as played before, or else
// the addon's `runtimeMs`; null when neither is known.
const remainingOf = (libraryItem, videoId, runtimeMs) => {
    const state = libraryItem && libraryItem.state;
    const length = state && state.video_id === videoId && state.duration > 0 ? state.duration : runtimeMs;
    return length > 0 ? length - resumePoint(libraryItem, videoId) : null;
};

module.exports = { endOf, resumePoint, remainingOf };
