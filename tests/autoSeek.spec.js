import { autoSeekDue } from '../src/player/seekFrames';

test('goes 2 s after the last key when no server answers with scenes', () => {
    expect(autoSeekDue(1900, null, false)).toBe(false);
    expect(autoSeekDue(2000, null, false)).toBe(true);
});

test('waits for the scene of a server that answers, 8 s at most', () => {
    expect(autoSeekDue(4000, null, true)).toBe(false);
    expect(autoSeekDue(4000, 1000, true)).toBe(false);
    expect(autoSeekDue(4200, 1200, true)).toBe(true);
    expect(autoSeekDue(1500, 1300, true)).toBe(false);
    expect(autoSeekDue(8000, null, true)).toBe(true);
});
