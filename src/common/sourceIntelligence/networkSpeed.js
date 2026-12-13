// Copyright (C) 2017-2026 Smart code 203358507

// The internet speed of the machine that downloads (the streaming server's),
// learnt from playback: the fastest download seen in a session, kept as a
// slow average over sessions. A torrent rarely uses the whole line, so a
// faster session raises it at once and a slower one lowers it gently.

const KEY = 'sourceIntelligence.speedMbps';
// Before any playback: a common home connection.
const DEFAULT_MBPS = 30;

const storage = () => {
    try {
        return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
        return null;
    }
};

const read = () => {
    const store = storage();
    const value = store ? Number(store.getItem(KEY)) : NaN;
    return value > 0 ? value : null;
};

const sessionStart = read();
let sessionPeak = 0;

// From the streaming server's statistics while a torrent plays.
const recordDownloadSpeed = (bytesPerSecond) => {
    if (!(bytesPerSecond > 0)) return;
    const mbps = bytesPerSecond * 8 / 1000000;
    if (mbps <= sessionPeak) return;
    sessionPeak = mbps;
    const value = sessionStart === null ? mbps : Math.max(mbps, sessionStart * 0.85 + mbps * 0.15);
    const store = storage();
    if (store) {
        try {
            store.setItem(KEY, String(Math.round(value * 10) / 10));
        } catch {
            // Storage full or disabled: keep ranking with the default.
        }
    }
};

const speedMbps = () => read() ?? DEFAULT_MBPS;

module.exports = { recordDownloadSpeed, speedMbps, DEFAULT_MBPS };
