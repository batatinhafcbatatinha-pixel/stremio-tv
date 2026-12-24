// The intro of the episode playing, found by the TV from its sound.
const { HOP_SECONDS } = require('./fingerprint');
const { readSeason, saveSeason } = require('./seasons');
const { isHeld, watchHold } = require('../player/subtitleSync/tvSpeech');

const SECONDS = 600; // intros are in the first 10 minutes
// How far ahead of the picture it listens: the film itself comes first.
const LEAD = 180;
// A fingerprint shorter than this is not worth comparing.
const LEAST = Math.floor(120 / HOP_SECONDS);

const SAME_FILE = 2000; // ms between the lengths of two copies of an episode

// onIntro({ start, end }) in ms, maybe more than once: a longer one replaces
// a jingle. Returns { at(ms), mark(startMs, endMs), stop() }.
const listenForIntro = ({ episode, durationMs, mediaUrl, positionMs, onIntro }) => {
    const season = readSeason(episode);
    const known = season.found[episode.episode];
    if (known && Math.abs(known.duration - durationMs) < SAME_FILE) onIntro({ start: known.start, end: known.end });
    const done = known && Math.abs(known.duration - durationMs) < SAME_FILE;
    const print = new Uint32Array(Math.ceil(SECONDS / HOP_SECONDS) + 1);
    let heard = 0;
    let position = positionMs;
    let worker = null;
    const allow = () => {
        if (worker) worker.postMessage({ upTo: isHeld() ? 0 : position / 1000 + LEAD });
    };
    const unwatch = watchHold(allow);
    const learn = (from, length, start, end) => {
        season.theme = print.slice(from, from + length);
        season.heard = null;
        season.found = { ...season.found, [episode.episode]: { start, end, duration: durationMs } };
        saveSeason(episode, season);
    };
    const stop = () => {
        unwatch();
        if (!worker) return;
        worker.terminate();
        worker = null;
        const before = season.heard;
        // Kept for the next episode, unless this one gave its intro away.
        if (!season.found[episode.episode] && heard >= LEAST && (before === null || before.episode !== episode.episode || before.print.length < heard)) {
            season.heard = { episode: episode.episode, print: print.slice(0, heard) };
            saveSeason(episode, season);
        }
    };
    if (!done) {
        const other = season.heard !== null && season.heard.episode !== episode.episode ? season.heard.print : null;
        worker = new Worker('scripts/intro.js');
        worker.onmessage = ({ data }) => {
            if (data.hashes) {
                print.set(data.hashes, heard);
                heard += data.hashes.length;
            } else if (data.length) {
                const start = Math.round(data.from * HOP_SECONDS * 1000);
                const end = Math.round((data.from + data.length) * HOP_SECONDS * 1000);
                learn(data.from, data.length, start, end);
                onIntro({ start, end });
            } else if (data.end) {
                if (data.error) console.warn('Intro:', data.error);
                stop();
            }
        };
        worker.onerror = stop;
        worker.postMessage({ url: mediaUrl, seconds: SECONDS, theme: season.theme, other });
        allow();
    }
    return {
        at: (ms) => {
            // Not at every tick: 10 s of slack are plenty in 180.
            if (Math.abs(ms - position) < 10000) return;
            position = ms;
            allow();
        },
        // The intro marked by hand teaches the theme for the other episodes.
        mark: (startMs, endMs) => {
            const from = Math.round(startMs / 1000 / HOP_SECONDS);
            const length = Math.round((endMs - startMs) / 1000 / HOP_SECONDS);
            if (length > 80 && from + length <= heard) learn(from, length, startMs, endMs);
        },
        stop,
    };
};

module.exports = { listenForIntro, INTRO_WITHIN: SECONDS * 1000 };
