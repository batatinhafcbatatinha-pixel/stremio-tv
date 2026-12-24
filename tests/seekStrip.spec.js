import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { assignScenes, landingTime, worthKeeping } from '../src/player/seekFrames';
import useSeekFrames from '../src/player/useSeekFrames';

global.IS_REACT_ACT_ENVIRONMENT = true;

const frame = (time, own = []) => ({ time, src: `f${time}`, own });

describe('scenes of the strip', () => {
    it('plays from the picture shown, unless that undoes the step', () => {
        expect(landingTime(110000, 104200, 100000)).toBe(104200);
        expect(landingTime(110000, 99000, 100000)).toBe(110000);
        expect(landingTime(90000, 84000, 100000)).toBe(84000);
        expect(landingTime(90000, null, 100000)).toBe(90000);
    });

    it('gives each scene the closest frame, each frame once', () => {
        const shown = assignScenes([null, 0, 10000, 20000], [frame(400), frame(9000), frame(12000)], 7500);
        expect(shown.get(0)).toBe('f400');
        expect(shown.get(10000)).toBe('f9000');
        expect(shown.get(20000)).toBe(undefined);
        // One keyframe between two scenes: only the closer one shows it.
        const single = assignScenes([0, 10000], [frame(6000, [0, 10000])], 7500);
        expect([single.get(0), single.get(10000)]).toEqual([undefined, 'f6000']);
    });
    it('shows the frame sent for a scene however far it is', () => {
        expect(assignScenes([10000], [frame(1000, [10000])], 7500).get(10000)).toBe('f1000');
        expect(assignScenes([10000], [frame(1000)], 7500).size).toBe(0);
    });
    it('keeps the requests near the strip', () => {
        const wanted = [30000, 40000, 50000];
        expect(worthKeeping(20000, wanted)).toBe(true);
        expect(worthKeeping(0, wanted)).toBe(false);
        expect(worthKeeping(40000, [])).toBe(false);
    });
});

describe('arrows faster than the frames', () => {
    const HASH = 'a'.repeat(40);
    const stream = { infoHash: HASH, fileIdx: 0 };
    let requests;
    let root;
    let frames;
    const View = ({ target }) => {
        const times = [-2, -1, 0, 1, 2].map((offset) => target + offset * 10000);
        frames = useSeekFrames(stream, 'http://pc:11470', [2, 1, 3, 0, 4].map((index) => times[index]), { times, gap: 10000 });
        return null;
    };
    const show = async (target) => {
        await act(async () => root.render(<View target={target} />));
        await act(async () => {
            jest.advanceTimersByTime(150);
        });
    };
    const flush = () => act(async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
    });
    beforeEach(() => {
        jest.useFakeTimers();
        requests = [];
        let blobs = 0;
        URL.createObjectURL = () => `blob:${++blobs}`;
        URL.revokeObjectURL = () => undefined;
        global.Image = class {
            set src(_) {
                this.naturalWidth = 384;
                Promise.resolve().then(() => this.onload());
            }
        };
        global.fetch = jest.fn((url, { signal }) => new Promise((resolve, reject) => {
            const at = Number(/at=(\d+)/.exec(url)[1]);
            requests.push({ at, signal, answer: () => resolve({
                ok: true,
                headers: { get: () => String(at * 1000) },
                blob: () => Promise.resolve({ size: 4, type: 'image/jpeg' }),
            }) });
            signal.addEventListener('abort', () => reject(new Error('aborted')));
        }));
        root = createRoot(document.createElement('div'));
    });
    afterEach(async () => {
        await act(async () => root.unmount());
        jest.useRealTimers();
        delete global.fetch;
    });
    it('finishes the frame under way, shows it, then asks for the whole strip', async () => {
        await show(100000);
        expect(requests.map(({ at }) => at)).toEqual([101]);
        await show(110000);
        await show(120000);
        expect(requests[0].signal.aborted).toBe(false);
        requests[0].answer();
        await flush();
        expect(frames.available).toBe(true);
        expect(frames.frameAt(100000)).toBe('blob:1');
        expect(requests.slice(1).map(({ at }) => at)).toEqual([121, 111, 131, 141]);
        requests.slice(1).forEach(({ answer }) => answer());
        await flush();
        const shown = [100000, 110000, 120000, 130000, 140000].map((time) => frames.frameAt(time));
        expect(new Set(shown).size).toBe(5);
        expect(shown.every(Boolean)).toBe(true);
    });
    it('drops it when the target jumps far away', async () => {
        await show(100000);
        await show(3000000);
        expect(requests[0].signal.aborted).toBe(true);
    });
});
