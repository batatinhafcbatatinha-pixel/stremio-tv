// Chances of voice (one each 32 ms) -> speech marked in 20 ms bins, with the
// rules of faster-whisper's get_speech_timestamps as stremio-subgen calls it
// (threshold 0.5, speech of 100 ms at least, pauses of 150 ms, 30 ms around).
const RATE = 16000;
const WINDOW = 512;
const BIN = RATE * 20 / 1000;
const ENTER = 0.5;
const LEAVE = 0.35;
const MIN_SPEECH = RATE * 0.1;
const MIN_PAUSE = RATE * 0.15;
const PAD = RATE * 0.03;

const speechRuns = (chances, samples) => {
    const runs = [];
    let from = -1;
    let quiet = 0;
    for (let i = 0; i < chances.length; i++) {
        if (chances[i] >= ENTER) {
            quiet = 0;
            if (from === -1) from = i * WINDOW;
        } else if (chances[i] < LEAVE && from !== -1) {
            if (quiet === 0) quiet = i * WINDOW;
            if (i * WINDOW - quiet < MIN_PAUSE) continue;
            if (quiet - from > MIN_SPEECH) runs.push([from, quiet]);
            from = -1;
            quiet = 0;
        }
    }
    if (from !== -1 && samples - from > MIN_SPEECH) runs.push([from, samples]);
    return runs.map(([start, end]) => [Math.max(0, start - PAD), Math.min(samples, end + PAD)]);
};

const speechBins = (chances, samples) => {
    const speech = new Uint8Array(Math.floor(samples / BIN));
    speechRuns(chances, samples).forEach(([start, end]) => speech.fill(1, Math.floor(start / BIN), Math.ceil(end / BIN)));
    return speech;
};

module.exports = { speechRuns, speechBins };
