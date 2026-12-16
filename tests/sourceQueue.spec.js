// Copyright (C) 2017-2026 Smart code 203358507

const { saveSourceQueue, takeNextSource, readAutoFallback, saveAutoFallback } = require('../src/common/sourceIntelligence/sourceQueue');

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
});

test('a failing source falls back to the next one unless the setting is off', () => {
    expect(readAutoFallback()).toBe(true);
    saveAutoFallback(false);
    expect(readAutoFallback()).toBe(false);
    saveAutoFallback(true);
    expect(readAutoFallback()).toBe(true);
});

test('the next source comes after the one that played, wrapping around', () => {
    const items = ['a', 'b', 'c'].map((id) => ({ href: `#/player/${id}`, label: id }));
    saveSourceQueue('tt1', '#/player/b', items);
    expect(takeNextSource('tt1').href).toBe('#/player/c');
    expect(takeNextSource('tt1').href).toBe('#/player/a');
    expect(takeNextSource('tt1')).toBe(null);
    expect(takeNextSource('tt2')).toBe(null);
});
