const fs = require('fs');
const path = require('path');
const { createVoiceModel } = require('../src/voice/model');
const { speechRuns, speechBins } = require('../src/voice/speechRuns');
const { createTvSpeech, pickStretches, isListening, holdListening } = require('../src/player/subtitleSync/tvSpeech');

describe('voice on the TV', () => {
    it('hears nothing in silence or in a plain tone, the same with and without SIMD', () => {
        const file = fs.readFileSync(path.join(__dirname, '../src/voice/silero-v6.f16'));
        const weights = new Uint8Array(file).buffer;
        const tone = Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 440 * i / 16000));
        const fast = createVoiceModel(weights);
        const { Module } = WebAssembly;
        WebAssembly.Module = function () { throw new Error('no SIMD'); };
        const plain = createVoiceModel(weights);
        WebAssembly.Module = Module;
        expect(Math.max(...fast(new Float32Array(16000)))).toBeLessThan(0.1);
        const heard = fast(tone);
        expect(heard).toHaveLength(32);
        expect(Math.max(...heard)).toBeLessThan(0.5);
        // Heard in pieces, as it arrives, it is the same.
        const advance = fast.listen(tone);
        [100, 5000, 5100, 12000].forEach(advance);
        expect(Array.from(advance(16000))).toEqual(Array.from(heard));
        plain(tone).forEach((chance, i) => expect(chance).toBeCloseTo(heard[i], 4));
    });

    it('joins short pauses, drops clicks and marks 20 ms bins', () => {
        const chances = new Float32Array(100);
        chances.fill(0.9, 10, 20);
        chances.fill(0.9, 22, 30); // a pause of 64 ms
        chances.fill(0.9, 60, 62); // a click
        const size = 100 * 512;
        expect(speechRuns(chances, size)).toEqual([[10 * 512 - 480, 30 * 512 + 480]]);
        const bins = speechBins(chances, size);
        expect(bins).toHaveLength(160);
        expect([bins[13], bins[14], bins[49], bins[50]]).toEqual([0, 1, 1, 0]);
    });

    it('answers as soon as enough stretches are ready, and when the film has no more', async () => {
        let worker;
        global.Worker = class {
            constructor() { worker = this; this.terminate = jest.fn(); }
            postMessage(message) { this.sent = message; }
        };
        const reader = createTvSpeech({ mediaUrl: 'u', durationMs: 6000000, positionMs: 5990000 });
        expect(worker.sent.starts.slice(0, 2)).toEqual([5640, 5670]);
        expect(worker.sent.starts).toHaveLength(12);
        expect(isListening()).toBe(true);
        const three = reader.gather(3);
        [0, 1, 2].forEach((start) => worker.onmessage({ data: { start, speech: new Uint8Array(1) } }));
        expect(await three).toBe(3);
        // The seek strip on screen: it stops, and goes on where it was.
        const first = worker;
        holdListening(true);
        expect(first.terminate).toHaveBeenCalled();
        expect(isListening()).toBe(true);
        holdListening(false);
        expect(worker).not.toBe(first);
        expect(worker.sent.starts).toHaveLength(9);
        expect(worker.sent.starts[0]).toBe(5730);
        const four = reader.gather(4);
        worker.onmessage({ data: { end: true, error: 'no audio this TV decodes' } });
        expect(await four).toBe(3);
        expect(reader.ended()).toBe(true);
        expect(reader.error()).toMatch(/no audio/);
        expect(worker.terminate).toHaveBeenCalled();
        reader.stop();
        expect(isListening()).toBe(false);
        delete global.Worker;
    });

    it('opens the film while the subtitles are read, then says where to listen', async () => {
        const sent = [];
        global.Worker = class {
            constructor() { this.terminate = jest.fn(); }
            postMessage(message) { sent.push(message); }
        };
        const reader = createTvSpeech({ mediaUrl: 'u', durationMs: 6000000, positionMs: 0, subtitles: Promise.resolve([]) });
        expect(sent).toEqual([{ url: 'u' }]);
        await Promise.resolve();
        expect(sent).toHaveLength(2);
        expect(sent[1].starts[0]).toBe(120);
        reader.stop();
        delete global.Worker;
    });

    it('listens where the subtitle has dialogue', () => {
        // 12 s of captions in each of these stretches; talk without a pause in the one at 300.
        const cues = [100, 160, 220, 400].map((start) => ({ start: start * 1000, end: start * 1000 + 12000 })).concat({ start: 300000, end: 330000 });
        expect(pickStretches(90, 600, [cues])).toEqual([90, 150, 210, 390]);
        // A quiet start is skipped.
        expect(pickStretches(90, 600, [cues.slice(1).concat({ start: 460000, end: 472000 })])[0]).toBe(150);
        // Too few: one after another.
        expect(pickStretches(90, 600, [cues.slice(0, 2)]).slice(0, 3)).toEqual([90, 120, 150]);
        // Two speeds, 4 % apart: only where both have dialogue, whichever fits this file.
        const at = (list) => list.map((start) => ({ start: start * 1000, end: start * 1000 + 12000 }));
        const slow = at([2110, 2230, 2290, 2350, 2500]).concat({ start: 5000000, end: 5002000 });
        const fast = at([2110, 2170, 2290, 2350, 2500]).concat({ start: 4795200, end: 4797120 });
        expect(pickStretches(2100, 5000, [slow, slow, fast])).toEqual([2100, 2280, 2340, 2490]);
        // One subtitle out of time does not decide.
        const late = cues.map((cue) => ({ start: cue.start + 60000, end: cue.end + 60000 }));
        expect(pickStretches(90, 600, [late, cues, cues])).toEqual([90, 150, 210, 390]);
    });
});
