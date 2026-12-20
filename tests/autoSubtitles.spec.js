import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

jest.mock('../src/player/subtitleSync/companionSpeech', () => ({ companionSpeech: jest.fn() }));
jest.mock('../src/player/subtitleSync/audioReference', () => ({ sampleSpeech: jest.fn() }));
jest.mock('../src/player/subtitleSync/auto', () => ({ evaluate: jest.fn() }));

const { companionSpeech } = require('../src/player/subtitleSync/companionSpeech');
const { sampleSpeech } = require('../src/player/subtitleSync/audioReference');
const { evaluate } = require('../src/player/subtitleSync/auto');
const useAutoSubtitles = require('../src/player/useAutoSubtitles');

global.IS_REACT_ACT_ENVIRONMENT = true;

const stream = { infoHash: '6a24e260ee9c435854793bed122fde3f44444193', fileIdx: 0 };
const track = (id, lang, content) => ({ id, lang, label: lang, origin: 'Addon', content });
const sample = { windows: [0, 30000, 60000].map(start => ({ start, speech: new Uint8Array([1]) })), durationMs: 6000000 };

const Harness = ({ tracks, duration, onAdd, buffering, deferAudio, cachedTrack, positionMs, preferredLanguage = 'por', secondaryLanguage = 'eng', requestedLanguage }) => {
    useAutoSubtitles({ stream, serverUrl: 'http://pc:11470/', companionUrl: 'http://pc:7861', duration, tracks,
        addTracks: onAdd, active: true, buffering, deferAudio, cachedTrack, positionMs, preferredLanguage, secondaryLanguage, requestedLanguage });
    return null;
};

const render = async (props) => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<Harness {...props} />));
    return root;
};

// Lets the timers and the promises they start run, step by step.
const settle = async (ms) => {
    await act(async () => {
        jest.advanceTimersByTime(ms);
    });
    for (let i = 0; i < 40; i++) {
        await act(async () => {
            jest.advanceTimersByTime(1);
            await Promise.resolve();
        });
    }
};

describe('automatic subtitles', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        companionSpeech.mockReset();
        sampleSpeech.mockReset();
        evaluate.mockReset();
    });
    afterEach(() => jest.useRealTimers());

    it('waits for a manual language when neither preference exists, then only evaluates that choice', async () => {
        companionSpeech.mockResolvedValue(sample);
        const props = { duration: 6000000, tracks: [track('a', 'fra', 'fr'), track('b', 'spa', 'es')],
            onAdd: jest.fn() };
        const root = await render(props);
        await settle(600);
        expect(companionSpeech).not.toHaveBeenCalled();
        expect(evaluate).not.toHaveBeenCalled();
        await act(async () => root.render(<Harness {...props} requestedLanguage="spa" />));
        await settle(600);
        expect(evaluate.mock.calls.map(([text]) => text)).toEqual(['es']);
        await act(async () => root.unmount());
    });

    it('defers audio for previews and resumes once playback is ready', async () => {
        companionSpeech.mockResolvedValue(sample);
        const props = { duration: 6000000, tracks: [track('a', 'pob', 'br')], onAdd: jest.fn() };
        const root = await render({ ...props, deferAudio: true });
        await settle(1000);
        expect(companionSpeech).not.toHaveBeenCalled();
        await act(async () => root.render(<Harness {...props} />));
        await settle(1000);
        expect(companionSpeech).toHaveBeenCalledTimes(1);
        await act(async () => root.unmount());
    });

    it('reuses a verified primary subtitle until another language is requested', async () => {
        companionSpeech.mockResolvedValue(sample);
        const props = { duration: 6000000, tracks: [track('a', 'pob', 'br'), track('b', 'eng', 'en')],
            cachedTrack: track('CACHED_AUTOSYNC_a', 'pob', 'br'), onAdd: jest.fn() };
        const root = await render(props);
        await settle(600);
        expect(companionSpeech).not.toHaveBeenCalled();
        await act(async () => root.render(<Harness {...props} requestedLanguage="eng" />));
        await settle(600);
        expect(companionSpeech).toHaveBeenCalledTimes(1);
        await act(async () => root.unmount());
    });

    it('does not sync English implicitly and reuses speech when another language is requested', async () => {
        companionSpeech.mockResolvedValue(sample);
        evaluate.mockImplementation(text => ({ score: 1, content: text }));
        const props = { duration: 6000000, secondaryLanguage: 'spa', onAdd: jest.fn(),
            tracks: [track('a', 'eng', 'en'), track('b', 'spa', 'es')] };
        const root = await render(props);
        await settle(500);
        expect(evaluate.mock.calls.map(([text]) => text)).toEqual(['es']);
        await act(async () => root.render(<Harness {...props} requestedLanguage="eng" />));
        await settle(500);
        expect(evaluate.mock.calls.map(([text]) => text)).toEqual(['es', 'en']);
        expect(companionSpeech).toHaveBeenCalledTimes(1);
        await act(async () => root.unmount());
    });

    it('samples fresh dialogue only for the preferred language', async () => {
        companionSpeech.mockResolvedValueOnce(sample).mockResolvedValue({ ...sample, later: true });
        evaluate.mockImplementation((text, audio) => text === 'fr' || audio.later ? { content: text, score: 1 } : null);
        const added = [];
        const root = await render({ preferredLanguage: 'por', duration: 6000000,
            tracks: [track('a', 'fra', 'fr'), track('b', 'pob', 'br')], onAdd: batch => added.push(...batch) });
        await settle(500);
        expect(added.filter(t => t.id.startsWith('AUTOSYNC_')).map(t => t.id)).toEqual([]);
        await settle(31000);
        expect(companionSpeech.mock.calls[1][0].positionMs).toBe(120000);
        expect(added.filter(t => t.id.startsWith('AUTOSYNC_')).map(t => t.id)).toEqual(['AUTOSYNC_b']);
        await act(async () => root.unmount());
    });

    it('waits for playback and samples at the latest playhead', async () => {
        companionSpeech.mockResolvedValue(sample);
        const props = { tracks: [track('a', 'pob', 'text')], duration: 6000000, onAdd: jest.fn() };
        const root = await render({ ...props, buffering: true });
        await settle(4000);
        expect(companionSpeech).not.toHaveBeenCalled();
        await act(async () => root.render(<Harness {...props} buffering={false} positionMs={321983} />));
        await settle(3000);
        expect(companionSpeech).toHaveBeenCalledWith(expect.objectContaining({ positionMs: 321983 }));
        await act(async () => root.unmount());
    });

    it('backs off a rate-limited host while still checking mirrors', async () => {
        const originalFetch = global.fetch;
        companionSpeech.mockResolvedValue(sample);
        global.fetch = jest.fn(async url => url.includes('mirror') ? { ok: true, text: async () => 'test' }
            : { status: 429, headers: { get: () => '30' } });
        const tracks = Array.from({ length: 8 }, (_, i) => ({ id: i, lang: 'pob',
            url: 'https://primary.test/' + i, fallbackUrl: 'https://mirror.test/' + i }));
        const root = await render({ tracks, duration: 6000000, onAdd: jest.fn() });
        try {
            await settle(500);
            expect(global.fetch.mock.calls.filter(([url]) => url.includes('primary')).length).toBeLessThanOrEqual(3);
            expect(evaluate).toHaveBeenCalledTimes(8);
        } finally {
            global.fetch = originalFetch;
            await act(async () => root.unmount());
        }
    });

    it('retries incomplete speech without losing pending subtitles', async () => {
        const window = { start: 0, speech: new Uint8Array([1]) };
        companionSpeech.mockResolvedValueOnce({ windows: [window] })
            .mockResolvedValue({ windows: [window, { ...window, start: 30000 }, { ...window, start: 60000 }] });
        evaluate.mockReturnValue({ score: 1, content: 'WEBVTT' });
        const added = [];
        const root = await render({ tracks: [track('a', 'pob', 'text')], duration: 6000000, onAdd: batch => added.push(...batch) });
        await settle(400);
        expect(evaluate).not.toHaveBeenCalled();
        expect(added.map(t => t.id)).toEqual(['UNVERIFIED_a']);
        await settle(30000);
        expect(added.map(t => t.id)).toEqual(['UNVERIFIED_a', 'AUTOSYNC_a']);
        await act(async () => root.unmount());
    });

    it('shows every subtitle that fits, moved into place, and none that does not', async () => {
        companionSpeech.mockResolvedValue(sample);
        evaluate.mockImplementation((text) => (text.startsWith('good') ? { score: text.length, content: `WEBVTT ${text}` } : null));
        const added = [];
        const tracks = [track('a', 'pob', 'good one'), track('b', 'pob', 'bad'), track('c', 'pob', 'good longer'), track('d', 'por', 'good'), track('e', 'eng', 'good one')];
        const root = await render({ tracks, duration: 6000000, onAdd: (batch) => added.push(...batch) });
        await settle(400);
        const synced = added.filter((item) => item.id.startsWith('AUTOSYNC_'));
        expect(synced.map((item) => item.id)).toEqual(['AUTOSYNC_c', 'AUTOSYNC_a']);
        expect(synced.every((item) => item.content.startsWith('WEBVTT'))).toBe(true);
        root.unmount();
    });

    it('shows the subtitles as they are, marked, when speech cannot be sampled', async () => {
        companionSpeech.mockResolvedValue(null);
        sampleSpeech.mockRejectedValue(new Error('no ffmpeg'));
        const added = [];
        const tracks = [track('a', 'pob', 'x'), track('b', 'pob', 'y'), track('c', 'pob', 'z'), track('d', 'pob', 'w'), track('e', 'eng', 'v')];
        const root = await render({ tracks, duration: 6000000, onAdd: (batch) => added.push(...batch) });
        await settle(10);
        expect(added.map((item) => item.id)).toEqual(['UNVERIFIED_a', 'UNVERIFIED_b', 'UNVERIFIED_c', 'UNVERIFIED_e']);
        expect(added[0].label).toBe('pob · unverified');
        await settle(30000);
        await settle(30000);
        await settle(30000);
        expect(companionSpeech).toHaveBeenCalledTimes(3);
        expect(added).toHaveLength(4);
        expect(evaluate).not.toHaveBeenCalled();
        root.unmount();
    });

    it('shows them as they are at once, then the ones that fit', async () => {
        companionSpeech.mockResolvedValue(sample);
        evaluate.mockImplementation((text) => (text.startsWith('good') ? { score: 1, content: `WEBVTT ${text}` } : null));
        const added = [];
        const tracks = [track('a', 'pob', 'good'), track('b', 'eng', 'bad')];
        const root = await render({ tracks, duration: 6000000, onAdd: (batch) => added.push(...batch) });
        await settle(400);
        // Both shown as they are at once; the one that fits joins them in time.
        expect(added.map((item) => item.id)).toEqual(['UNVERIFIED_a', 'UNVERIFIED_b', 'AUTOSYNC_a']);
        root.unmount();
    });

    it('shows them as they are right away when the stream cannot be sampled', async () => {
        const added = [];
        const Bare = ({ onAdd }) => {
            useAutoSubtitles({ stream: { url: 'x', behaviorHints: { proxyHeaders: {} } }, serverUrl: 'http://pc:11470/', companionUrl: null, duration: 6000000, tracks: [track('a', 'eng', 'x')], addTracks: onAdd, active: true });
            return null;
        };
        const container = document.createElement('div');
        const root = createRoot(container);
        await act(async () => root.render(<Bare onAdd={(batch) => added.push(...batch)} />));
        await settle(10);
        expect(added.map((item) => item.id)).toEqual(['UNVERIFIED_a']);
        expect(companionSpeech).not.toHaveBeenCalled();
        root.unmount();
    });

    it('drops mirrors of one file and waits for the duration before deciding it is live', async () => {
        companionSpeech.mockResolvedValue(sample);
        evaluate.mockImplementation(() => ({ score: 1, content: 'WEBVTT same' }));
        const added = [];
        const tracks = [track('a', 'eng', 'x'), track('b', 'eng', 'y')];
        const root = await render({ tracks, duration: 0, onAdd: (batch) => added.push(...batch) });
        await settle(10000);
        expect(added).toEqual([]);
        await act(async () => root.render(<Harness tracks={tracks} duration={6000000} onAdd={(batch) => added.push(...batch)} />));
        await settle(400);
        expect(added.filter((item) => item.id.startsWith('AUTOSYNC_')).map((item) => item.id)).toEqual(['AUTOSYNC_a']);
        root.unmount();
    });
});
