// The sound of a film from the streaming server, for the TV's own listeners
// (dialogue in voiceWorker.js, intros in src/intro).
import { ALL_FORMATS, AudioSampleSink, Input, UrlSource } from 'mediabunny';
import { registerAc3Decoder } from '@mediabunny/ac3';
import { rangeOf } from '../frames/rangeOf';
import { readAviSound } from '../frames/avi';
import { aviSamples } from './aviAudio';

// The first track the TV can decode: a remux often starts with DTS or TrueHD
// and carries AC-3 next. Any language speaks at the same moments.
const pickTrack = async (input) => {
    const primary = await input.getPrimaryAudioTrack();
    const tracks = (primary ? [primary] : []).concat(await input.getAudioTracks());
    for (const track of tracks) if (await track.canDecode()) return track;
    throw new Error('no audio this TV decodes');
};

// Adds a decoded block to `pcm`, which starts at `at` s, mixed to one channel
// at `rate`.
const mix = (sample, pcm, at, rate) => {
    const frames = sample.numberOfFrames;
    const channels = sample.numberOfChannels;
    const planes = [];
    for (let i = 0; i < Math.min(3, channels); i++) {
        const plane = new Float32Array(frames);
        sample.copyTo(plane, { planeIndex: i, format: 'f32-planar' });
        planes.push(plane);
    }
    const step = sample.sampleRate / rate;
    const base = Math.round((sample.timestamp - at) * rate);
    const count = Math.round(frames / step);
    for (let i = Math.max(0, -base); i < count && base + i < pcm.length; i++) {
        const from = Math.floor(i * step);
        const to = Math.min(frames, Math.max(from + 1, Math.floor((i + 1) * step)));
        let sum = 0;
        for (let k = from; k < to; k++) {
            // The dialogue is in the third channel of 5.1 and 7.1.
            sum += channels > 2 ? 0.707 * planes[2][k] + 0.35 * (planes[0][k] + planes[1][k]) :
                channels === 2 ? 0.5 * (planes[0][k] + planes[1][k]) : planes[0][k];
        }
        pcm[base + i] = sum / Math.max(1, to - from);
    }
};

// What of the film is kept in memory: the reader's own limit, 64 MB, left the
// TV with too little for the rest.
const CACHE_BYTES = 8 * 1024 * 1024;

// Before Chrome 106 (LG up to 2024) a decoder says nothing when it takes work
// off its queue, and the library waits to hear it: the queue is watched.
if (typeof AudioDecoder === 'function' && !AudioDecoder.prototype.addEventListener) {
    AudioDecoder.prototype.addEventListener = function (type, listener) {
        if (type !== 'dequeue') return;
        let before = 0;
        const timer = setInterval(() => {
            const now = this.state === 'closed' ? 0 : this.decodeQueueSize;
            if (now === 0 || now < before) listener();
            before = now;
            if (this.state === 'closed') clearInterval(timer);
        }, 20);
    };
}

// { samples(from, to) } in seconds, the decoded blocks one by one.
const openAudio = async (url) => {
    registerAc3Decoder();
    const input = new Input({ source: new UrlSource(url, { maxCacheSize: CACHE_BYTES }), formats: ALL_FORMATS });
    try {
        return new AudioSampleSink(await pickTrack(input));
    } catch (error) {
        const read = rangeOf(url, new AbortController().signal);
        const chunks = await readAviSound(read).catch(() => null);
        if (chunks === null) throw error;
        return { samples: aviSamples(read, chunks) };
    }
};

export { openAudio, mix };
