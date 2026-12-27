import { aheadOf, bufferedUrl } from '../src/player/usePlayerBuffer';

const element = (currentTime, ranges, state) => ({ currentTime, seeking: false, readyState: 4, ...state, buffered: { length: ranges.length, start: (i) => ranges[i][0], end: (i) => ranges[i][1] } });

describe('player buffer', () => {
    it('is what follows the moment on screen', () => {
        expect(aheadOf(element(100, [[90, 130]]))).toBe(30);
        expect(aheadOf(element(100, [[0, 50], [95, 108]]))).toBe(8);
        expect(aheadOf(element(100, [[0, 50]]))).toBe(0);
        expect(aheadOf(element(0, []))).toBe(0);
    });

    it('is nothing during a seek, so that the film is not held back', () => {
        expect(aheadOf(element(0, [[0, 36]], { seeking: true }))).toBe(0);
        expect(aheadOf(element(0, [[0, 36]], { readyState: 2 }))).toBe(0);
    });

    it('is sent for the file playing, or for the main one', () => {
        expect(bufferedUrl('http://127.0.0.1:11470/', { infoHash: 'abc', fileIdx: 2 }, 12.34, 5712.4)).toBe('http://127.0.0.1:11470/abc/2/buffered?ahead=12.3&duration=5712');
        expect(bufferedUrl('http://127.0.0.1:11470/', { infoHash: 'abc' }, 0, 60)).toBe('http://127.0.0.1:11470/abc/-1/buffered?ahead=0.0&duration=60');
    });
});
