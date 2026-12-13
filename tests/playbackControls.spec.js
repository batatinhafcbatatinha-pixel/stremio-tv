import { AB_OFF, markAB, abLoopTarget, frameStepTarget } from '../src/player/playbackControls';
import { readColorKeys, saveColorKey, DEFAULT_COLOR_KEYS } from '../src/common/colorKeys';
import { parseSpriteVtt, cueAt } from '../src/player/spriteVtt';

describe('A-B repeat', () => {
    it('sets A, then B, then clears', () => {
        const a = markAB(AB_OFF, 10000);
        expect(a).toEqual({ a: 10000, b: null });
        const ab = markAB(a, 20000);
        expect(ab).toEqual({ a: 10000, b: 20000 });
        expect(markAB(ab, 30000)).toEqual(AB_OFF);
    });

    it('jumps back to A once past B', () => {
        expect(abLoopTarget({ a: 10000, b: 20000 }, 20100)).toBe(10000);
        expect(abLoopTarget({ a: 10000, b: 20000 }, 15000)).toBeNull();
    });
});

describe('frame step', () => {
    it('moves one frame at 24 fps when the rate is unknown', () => {
        expect(frameStepTarget(1000, 1)).toBeCloseTo(1000 + 1000 / 24 + 1, 0);
        expect(frameStepTarget(0, -1)).toBe(0);
    });
});

describe('colored keys', () => {
    beforeEach(() => window.localStorage.clear());

    it('keeps the defaults and saves a choice', () => {
        expect(readColorKeys()).toEqual(DEFAULT_COLOR_KEYS);
        saveColorKey('yellow', 'abRepeat');
        expect(readColorKeys().yellow).toBe('abRepeat');
        expect(readColorKeys().red).toBe('subtitles');
    });

    it('ignores unknown actions', () => {
        window.localStorage.setItem('player.colorKeys', JSON.stringify({ red: 'explode' }));
        expect(readColorKeys().red).toBe('subtitles');
    });
});

describe('sprite index', () => {
    it('finds the cue of a time', () => {
        const cues = parseSpriteVtt('WEBVTT\n\n00:00:00.000 --> 00:00:10.000\ns0.jpg#xywh=0,0,160,90\n\n00:00:10.000 --> 00:00:20.000\ns0.jpg#xywh=160,0,160,90\n');
        expect(cueAt(cues, 12).x).toBe(160);
        expect(cueAt(cues, 25)).toBeNull();
    });
});
