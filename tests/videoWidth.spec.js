const { readVideoWidth, saveVideoWidth, playbackWidth, widthOptions } = require('../src/common/videoWidth');

beforeEach(() => {
    const values = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
    } });
});

test('keeps original playback by default and for invalid saved values', () => {
    expect(readVideoWidth()).toBe('original');
    expect(playbackWidth()).toBeNull();
    saveVideoWidth('invalid');
    expect(playbackWidth()).toBeNull();
});

test('persists each supported width and automatic detection', () => {
    for (const width of ['3840', '1920', '1280']) {
        saveVideoWidth(width);
        expect(playbackWidth()).toBe(Number(width));
    }
    saveVideoWidth('auto');
    expect(playbackWidth()).toBe('auto');
    expect(widthOptions((key) => key).map((option) => option.value))
        .toEqual(['original', 'auto', '3840', '1920', '1280']);
});

test('disabled storage falls back to original playback without throwing', () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw Error('disabled'); } });
    expect(() => saveVideoWidth('1280')).not.toThrow();
    expect(playbackWidth()).toBeNull();
});

test('preparation is opt-in and persists independently of resolution', () => {
    const { readPreparation, savePreparation } = require('../src/common/videoWidth');
    expect(readPreparation()).toBe(false);
    savePreparation(true);
    expect(readPreparation()).toBe(true);
    expect(playbackWidth()).toBeNull();
    savePreparation(false);
    expect(readPreparation()).toBe(false);
});

test('reads the AVPlay buffer experiment only when set to whole seconds', () => {
    const { readBufferSeconds } = require('../src/common/videoWidth');
    expect(readBufferSeconds()).toBeNull();
    localStorage.setItem('player.bufferSeconds', '4');
    expect(readBufferSeconds()).toBe(4);
    localStorage.setItem('player.bufferSeconds', '0');
    expect(readBufferSeconds()).toBeNull();
    localStorage.setItem('player.bufferSeconds', '2.5');
    expect(readBufferSeconds()).toBeNull();
});
