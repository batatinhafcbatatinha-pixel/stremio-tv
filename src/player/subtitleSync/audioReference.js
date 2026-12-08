// Copyright (C) 2017-2026 Smart code 203358507

// Speech reference from the audio of the file being played.
//
// The streaming server exposes the media as HLS (`/hlsv2/<id>/master.m3u8`),
// with the audio as ~4 s fMP4 segments that can be fetched at any position.
// A few windows spread over the video are fetched, decoded with Web Audio and
// run through voice activity detection. Only a small part of the file is read.

const { detectSpeech } = require('./vad');

const SAMPLE_RATE = 16000;

const noop = () => undefined;

const parsePlaylist = (text, baseUrl) => {
    const lines = text.split(/\r?\n/);
    const resolve = (uri) => new URL(uri, baseUrl).toString();
    const segments = [];
    let map = null;
    let time = 0;
    let duration = null;
    lines.forEach((line) => {
        const mapMatch = /^#EXT-X-MAP:.*URI="([^"]+)"/.exec(line);
        if (mapMatch !== null) {
            map = resolve(mapMatch[1]);
            return;
        }
        const infMatch = /^#EXTINF:([\d.]+)/.exec(line);
        if (infMatch !== null) {
            duration = parseFloat(infMatch[1]) * 1000;
            return;
        }
        if (line && !line.startsWith('#') && duration !== null) {
            segments.push({ url: resolve(line), start: time, duration });
            time += duration;
            duration = null;
        }
    });
    return { map, segments };
};

const audioPlaylistUrl = (masterText, masterUrl) => {
    const match = /^#EXT-X-MEDIA:TYPE=AUDIO.*URI="([^"]+)"/m.exec(masterText);
    return match !== null ? new URL(match[1], masterUrl).toString() : null;
};

const fetchOk = async (url, signal, type = 'text') => {
    const response = await fetch(url, { signal });
    if (!response.ok) {
        throw new Error(`Request failed (${response.status}): ${url}`);
    }
    return type === 'buffer' ? response.arrayBuffer() : response.text();
};

const decodeMono = async (buffer) => {
    const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const context = new OfflineContext(1, 1, SAMPLE_RATE);
    const audio = await new Promise((resolve, reject) => {
        const result = context.decodeAudioData(buffer, resolve, reject);
        if (result && typeof result.then === 'function') {
            result.then(resolve, reject);
        }
    });
    if (audio.numberOfChannels === 1) {
        return audio.getChannelData(0);
    }
    const mono = new Float32Array(audio.length);
    for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const data = audio.getChannelData(channel);
        for (let i = 0; i < data.length; i++) {
            mono[i] += data[i] / audio.numberOfChannels;
        }
    }
    return mono;
};

const concat = (buffers) => {
    const total = buffers.reduce((sum, buffer) => sum + buffer.byteLength, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    buffers.forEach((buffer) => {
        result.set(new Uint8Array(buffer), offset);
        offset += buffer.byteLength;
    });
    return result.buffer;
};

// Window start times spread over the video, skipping the very start and end
// (logos, credits).
const pickWindows = (durationMs, count, windowMs) => {
    const usable = Math.max(0, durationMs - windowMs);
    if (usable <= 0) {
        return [0];
    }
    const windows = [];
    for (let i = 0; i < count; i++) {
        windows.push(Math.round(usable * (i + 0.5) / count));
    }
    return windows;
};

// The streaming server runs a limited number of HLS converters (1 by default)
// and a new one kills the oldest, which may be the one the player is
// transcoding with. While sampling, allow one more converter, then restore.
const reserveConverterSlot = async (server) => {
    try {
        const response = await fetch(`${server}/settings`);
        const settings = await response.json();
        const current = settings && settings.values ? settings.values.transcodeConcurrency : null;
        if (typeof current !== 'number' || current >= 2) {
            return noop;
        }
        const update = (value) => fetch(`${server}/settings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ transcodeConcurrency: value }),
        });
        await update(current + 1);
        return () => update(current).catch(noop);
    } catch (error) {
        console.warn('Could not reserve a converter slot', error);
        return noop;
    }
};

const sampleSpeech = async ({ streamingServerUrl, mediaUrl, durationMs = null, binMs = 20, windowCount = 6, windowMs = 45000, onProgress = noop, signal }) => {
    const server = streamingServerUrl.replace(/\/+$/, '');
    const id = `subsync${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const releaseSlot = await reserveConverterSlot(server);
    const query = new URLSearchParams([['mediaURL', mediaUrl], ['videoCodecs', 'h264'], ['audioCodecs', 'aac'], ['maxAudioChannels', '2']]);
    const masterUrl = `${server}/hlsv2/${id}/master.m3u8?${query.toString()}`;
    try {
        const master = await fetchOk(masterUrl, signal);
        const playlistUrl = audioPlaylistUrl(master, masterUrl);
        if (playlistUrl === null) {
            throw new Error('The media has no audio track');
        }
        const playlist = parsePlaylist(await fetchOk(playlistUrl, signal), playlistUrl);
        if (playlist.segments.length === 0) {
            throw new Error('Empty audio playlist');
        }
        const totalMs = durationMs || playlist.segments[playlist.segments.length - 1].start + playlist.segments[playlist.segments.length - 1].duration;
        const init = playlist.map !== null ? await fetchOk(playlist.map, signal, 'buffer') : null;
        const starts = pickWindows(totalMs, Math.max(1, Math.min(windowCount, Math.floor(totalMs / windowMs))), windowMs);
        const windows = [];
        for (let w = 0; w < starts.length; w++) {
            const segments = playlist.segments.filter((segment) => segment.start + segment.duration > starts[w] && segment.start < starts[w] + windowMs);
            if (segments.length === 0) {
                continue;
            }
            const buffers = [];
            for (const segment of segments) {
                buffers.push(await fetchOk(segment.url, signal, 'buffer'));
            }
            const samples = await decodeMono(concat(init !== null ? [init, ...buffers] : buffers));
            windows.push({ start: segments[0].start, speech: detectSpeech(samples, SAMPLE_RATE, { binMs }) });
            onProgress((w + 1) / starts.length);
        }
        return { windows, durationMs: totalMs };
    } finally {
        await fetch(`${server}/hlsv2/${id}/destroy`).catch(noop);
        await releaseSlot();
    }
};

module.exports = { sampleSpeech, parsePlaylist, audioPlaylistUrl, pickWindows };
