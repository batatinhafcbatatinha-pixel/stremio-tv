// The MP3 sound of an AVI (old series), which the media library does not open:
// its pieces, given by the index, put together are an MP3 file.
import { AudioSampleSink, BufferSource, Input, MP3 } from 'mediabunny';

// Seconds read at a time: sound and picture come together in the file.
const BLOCK = 10;
// An MP3 frame may lean on the ones before it.
const LEAD = 0.2;

// Same as AudioSampleSink.samples: the decoded blocks between two moments.
export const aviSamples = (read, chunks) => async function* (from, to) {
    for (let start = from; start < to; start += BLOCK) {
        const end = Math.min(to, start + BLOCK);
        const block = chunks.filter((chunk, index) => chunk.time < end && (index + 1 === chunks.length || chunks[index + 1].time > start - LEAD));
        if (block.length === 0) return;
        const first = block[0].at;
        const last = block[block.length - 1];
        const bytes = await read(first, last.at + last.size - first);
        const sound = new Uint8Array(block.reduce((sum, { size }) => sum + size, 0));
        let filled = 0;
        block.forEach(({ at, size }) => {
            sound.set(bytes.subarray(at - first, at - first + size), filled);
            filled += size;
        });
        const track = await new Input({ source: new BufferSource(sound), formats: [MP3] }).getPrimaryAudioTrack();
        for await (const sample of new AudioSampleSink(track).samples()) {
            const time = sample.timestamp + block[0].time;
            if (time + sample.duration <= start || time >= end) {
                sample.close();
                continue;
            }
            sample.setTimestamp(time);
            yield sample;
        }
    }
};
