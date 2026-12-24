// Speech windows found by the TV itself, without a PC (src/voice): stretches
// of 30 s after the point being watched, which the player downloads anyway,
// where the subtitles have dialogue (in a quiet part of Dune, 8 in a row said
// nothing about the timing). They come one by one, so the subtitles are tried
// as soon as there are enough and the reading stops when one fits.
const SECONDS = 30;
const MAX_WINDOWS = 12;
// Films open with logos and music: nobody speaks yet.
const OPENING = 120;
// How far ahead dialogue is looked for, in stretches, and how much of one the
// captions must cover: neither silence nor talk without a pause lines up.
const AHEAD = 80;
const TALK = [0.25, 0.85];

// A film comes at two speeds, 25 fps running 4 % faster, and its subtitles for
// both, minutes apart late in it. Told by where they end: at the same line as
// another one, 4 % sooner. Which speed this file has is not known yet, so each
// group has its say.
const PAL = 25 / 23.976;
const bySpeed = (subtitles) => {
    const ends = subtitles.map((cues) => (cues.length > 0 ? cues[cues.length - 1].end : 0));
    const fast = ends.map((end) => ends.some((other) => Math.abs(other - end * PAL) < 10000));
    return [subtitles.filter((_, index) => fast[index]), subtitles.filter((_, index) => !fast[index])].filter((group) => group.length > 0);
};

// Where to listen (s), in order: stretches with dialogue in most of the
// subtitles (each a list of cues; one alone may be the one out of time), else
// one after another.
const pickStretches = (from, end, subtitles) => {
    const groups = bySpeed(subtitles);
    const all = [];
    for (let at = from; at + SECONDS <= end && all.length < AHEAD; at += SECONDS) all.push(at);
    const talks = (cues, at) => {
        let covered = 0;
        cues.forEach((cue) => {
            covered += Math.max(0, Math.min(cue.end / 1000, at + SECONDS) - Math.max(cue.start / 1000, at));
        });
        return covered >= TALK[0] * SECONDS && covered <= TALK[1] * SECONDS;
    };
    const most = (group, at) => group.filter((cues) => talks(cues, at)).length * 2 > group.length;
    const talk = groups.length === 0 ? [] : all.filter((at) => groups.every((group) => most(group, at)));
    return (talk.length < 4 ? all : talk).slice(0, MAX_WINDOWS);
};

// The TV has memory for one model at a time: the X-Ray learns its faces once
// nobody is listening.
let listening = 0;
const isListening = () => listening > 0;

// The seek strip on screen goes first: with the film, the listening and the
// scenes of a 4K file read at once, the TV's torrent server went down. The
// listening stops there and goes on with the stretches it had left.
let held = false;
const listeners = new Set();
const holdListening = (on) => {
    if (held === on) return;
    held = on;
    listeners.forEach((listener) => listener());
};

const isHeld = () => held;
const watchHold = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

const tvHearsSpeech = () => typeof Worker === 'function' && typeof AudioDecoder === 'function' && typeof WebAssembly === 'object';

// subtitles: lists of cues, or a promise of them. The stretches come in the
// order picked, one message each.
const createTvSpeech = ({ mediaUrl, durationMs, positionMs = 0, subtitles = [] }) => {
    const windows = [];
    let waiting = [];
    let ended = false;
    let error = null;
    let worker = null;
    listening += 1;
    const settle = () => {
        waiting = waiting.filter(({ count, resolve }) => {
            if (!ended && windows.length < count) return true;
            resolve(windows.length);
            return false;
        });
    };
    const rest = () => {
        if (worker) worker.terminate();
        worker = null;
    };
    const stop = () => {
        if (!ended) listening -= 1;
        ended = true;
        listeners.delete(turn);
        rest();
        settle();
    };
    const last = durationMs / 1000 - MAX_WINDOWS * SECONDS;
    const from = Math.max(0, Math.min(Math.max(OPENING, positionMs / 1000), last));
    // Null until the subtitles are read; meanwhile the worker opens the film's
    // sound and the voice model.
    let starts = null;
    const listen = () => {
        if (!worker) open();
        worker.postMessage({ url: mediaUrl, starts: starts.slice(windows.length), seconds: SECONDS });
    };
    const open = () => {
        worker = new Worker('scripts/voice.js');
        worker.onmessage = ({ data }) => {
            if (data.end) {
                error = data.error || null;
                stop();
                return;
            }
            windows.push(data);
            settle();
        };
        worker.onerror = (event) => {
            error = (event && event.message) || 'worker';
            stop();
        };
    };
    const warm = () => {
        open();
        worker.postMessage({ url: mediaUrl });
    };
    function turn() {
        if (held) rest();
        else if (starts === null) warm();
        else if (windows.length < starts.length) listen();
        else stop();
    }
    listeners.add(turn);
    const begin = (list) => {
        if (ended) return;
        starts = pickStretches(from, durationMs / 1000, list);
        if (!held) listen();
    };
    if (Array.isArray(subtitles)) {
        begin(subtitles);
    } else {
        if (!held) warm();
        subtitles.then(begin, () => begin([]));
    }
    return {
        // How many there are once `count` of them, or no more, are ready.
        gather: (count) => new Promise((resolve) => {
            waiting.push({ count, resolve });
            settle();
        }),
        sample: () => ({ windows: windows.slice(), durationMs }),
        ended: () => ended,
        error: () => error,
        stop,
    };
};

module.exports = { createTvSpeech, tvHearsSpeech, pickStretches, isListening, isHeld, watchHold, holdListening };
