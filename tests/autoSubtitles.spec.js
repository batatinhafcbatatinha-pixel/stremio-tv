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

const Harness = ({ tracks, duration, onAdd }) => {
    useAutoSubtitles({ stream, serverUrl: 'http://pc:11470/', companionUrl: 'http://pc:7861', duration, tracks, addTracks: onAdd, active: true });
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

    it('shows every subtitle that fits, moved into place, and none that does not', async () => {
        companionSpeech.mockResolvedValue({ windows: [{ start: 0, speech: new Uint8Array(10) }], durationMs: 6000000 });
        evaluate.mockImplementation((text) => (text.startsWith('good') ? { score: text.length, content: `WEBVTT ${text}` } : null));
        const added = [];
        const tracks = [track('a', 'pob', 'good one'), track('b', 'pob', 'bad'), track('c', 'pob', 'good longer'), track('d', 'por', 'good'), track('e', 'eng', 'good one')];
        const root = await render({ tracks, duration: 6000000, onAdd: (batch) => added.push(...batch) });
        await settle(400);
        const synced = added.filter((item) => item.id.startsWith('AUTOSYNC_'));
        expect(synced.map((item) => item.id)).toEqual(['AUTOSYNC_c', 'AUTOSYNC_a', 'AUTOSYNC_e', 'AUTOSYNC_d']);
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
        companionSpeech.mockResolvedValue({ windows: [{ start: 0, speech: new Uint8Array(10) }], durationMs: 6000000 });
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
        companionSpeech.mockResolvedValue({ windows: [{ start: 0, speech: new Uint8Array(10) }], durationMs: 6000000 });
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
