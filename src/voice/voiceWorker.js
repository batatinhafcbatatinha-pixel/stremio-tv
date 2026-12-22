// Where people speak in the sound of the film, found by the TV itself: reads
// the audio from the streaming server, decodes it (AAC with the TV's decoder,
// Dolby AC-3 and E-AC-3 with ffmpeg's, which the TV only gives its player)
// and runs Silero VAD. One message per stretch, as soon as it is ready.
import { ALL_FORMATS, AudioSampleSink, Input, UrlSource } from 'mediabunny';
import { registerAc3Decoder } from '@mediabunny/ac3';
import { createVoiceModel } from './model';
import { speechBins } from './speechRuns';
import readFile from '../common/readFile';
import weightsUrl from './silero-v6.f16';

const RATE = 16000;

// The first track the TV can decode: a remux often starts with DTS or TrueHD
// and carries AC-3 next. Any language speaks at the same moments.
const pickTrack = async (input) => {
    const primary = await input.getPrimaryAudioTrack();
    const tracks = (primary ? [primary] : []).concat(await input.getAudioTracks());
    for (const track of tracks) if (await track.canDecode()) return track;
    throw new Error('no audio this TV decodes');
};

// Adds a decoded block, mixed to one channel at 16 kHz.
const mix = (sample, pcm, at) => {
    const frames = sample.numberOfFrames;
    const channels = sample.numberOfChannels;
    const planes = [];
    for (let i = 0; i < Math.min(3, channels); i++) {
        const plane = new Float32Array(frames);
        sample.copyTo(plane, { planeIndex: i, format: 'f32-planar' });
        planes.push(plane);
    }
    const step = sample.sampleRate / RATE;
    const base = Math.round((sample.timestamp - at) * RATE);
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

const run = async ({ url, starts, seconds }) => {
    registerAc3Decoder();
    const input = new Input({ source: new UrlSource(url, { maxCacheSize: CACHE_BYTES }), formats: ALL_FORMATS });
    const [detect, track] = await Promise.all([
        readFile(weightsUrl).catch(() => { throw new Error('no voice model'); }).then(createVoiceModel),
        pickTrack(input),
    ]);
    const size = seconds * RATE;
    const sink = new AudioSampleSink(track);
    let next = 0;
    while (next < starts.length) {
        // Stretches one after another are read in one go.
        let last = next;
        while (last + 1 < starts.length && starts[last + 1] === starts[last] + seconds) last += 1;
        let pcm = new Float32Array(size);
        // Heard as it comes: the film goes on arriving meanwhile.
        let advance = detect.listen(pcm);
        const finish = () => {
            self.postMessage({ start: Math.round(starts[next] * 1000), speech: speechBins(advance(size), size) });
            next += 1;
            pcm = new Float32Array(size);
            advance = detect.listen(pcm);
        };
        for await (const sample of sink.samples(starts[next], starts[last] + seconds)) {
            // A block over the edge belongs to both stretches.
            while (next < last && sample.timestamp >= starts[next] + seconds) finish();
            advance(Math.max(0, Math.floor((sample.timestamp - starts[next]) * RATE)));
            mix(sample, pcm, starts[next]);
            sample.close();
        }
        while (next <= last) finish();
    }
};

self.onmessage = ({ data }) => {
    run(data).then(() => self.postMessage({ end: true }), (error) => self.postMessage({ end: true, error: String(error && error.message || error) }));
};
