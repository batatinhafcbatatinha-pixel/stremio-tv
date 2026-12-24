// Where people speak in the sound of the film, found by the TV itself: reads
// the audio from the streaming server, decodes it (AAC with the TV's decoder,
// Dolby AC-3 and E-AC-3 with ffmpeg's, which the TV only gives its player)
// and runs Silero VAD. One message per stretch, as soon as it is ready.
import { mix, openAudio } from './filmAudio';
import { createVoiceModel } from './model';
import { speechBins } from './speechRuns';
import readFile from '../common/readFile';
import weightsUrl from './silero-v6.f16';

const RATE = 16000;

// Asked for without stretches first, while the subtitles that choose them are
// on their way.
let opened = null;
const open = (url) => {
    if (opened === null) {
        opened = Promise.all([
            readFile(weightsUrl).catch(() => { throw new Error('no voice model'); }).then(createVoiceModel),
            openAudio(url),
        ]);
        opened.catch(() => undefined);
    }
    return opened;
};

const run = async ({ url, starts, seconds }) => {
    const [detect, sink] = await open(url);
    const size = seconds * RATE;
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
            mix(sample, pcm, starts[next], RATE);
            sample.close();
        }
        while (next <= last) finish();
    }
};

self.onmessage = ({ data }) => {
    if (!data.starts) {
        open(data.url);
        return;
    }
    run(data).then(() => self.postMessage({ end: true }), (error) => self.postMessage({ end: true, error: String(error && error.message || error) }));
};
