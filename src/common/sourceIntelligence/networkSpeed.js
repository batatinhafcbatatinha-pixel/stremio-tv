// Copyright (C) 2017-2026 Smart code 203358507

// The internet speed of the machine that downloads (the streaming server's),
// learnt from playback: the fastest download seen in a session, kept as a
// slow average over sessions. A torrent rarely uses the whole line, so a
// faster session raises it at once and a slower one lowers it gently.

// Learnt per kind of server (serverProfile): the TV's own downloads on its
// Wi-Fi and small processor, a PC on its own line. The PC keeps the old key:
// everything learnt before the TV had a server of its own was a PC's.
const KEY = 'sourceIntelligence.speedMbps';
const keyOf = (kind) => (kind && kind !== 'pc' ? `${KEY}.${kind}` : KEY);
// Before any playback: a common home connection; less for the TV's server.
const DEFAULTS = { pc: 30, mobile: 30, tv: 15 };
const DEFAULT_MBPS = DEFAULTS.pc;

const storage = () => {
    try {
        return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
        return null;
    }
};

const read = (kind) => {
    const store = storage();
    const value = store ? Number(store.getItem(keyOf(kind))) : NaN;
    return value > 0 ? value : null;
};

// Per kind: the value when this session began, and its fastest download.
const sessions = {};
const session = (kind) => {
    const key = keyOf(kind);
    if (!sessions[key]) sessions[key] = { start: read(kind), peak: 0 };
    return sessions[key];
};

// From the streaming server's statistics while a torrent plays.
const recordDownloadSpeed = (bytesPerSecond, kind = 'pc') => {
    if (!(bytesPerSecond > 0)) return;
    const mbps = bytesPerSecond * 8 / 1000000;
    const current = session(kind);
    if (mbps <= current.peak) return;
    current.peak = mbps;
    const value = current.start === null ? mbps : Math.max(mbps, current.start * 0.85 + mbps * 0.15);
    const store = storage();
    if (store) {
        try {
            store.setItem(keyOf(kind), String(Math.round(value * 10) / 10));
        } catch {
            // Storage full or disabled: keep ranking with the default.
        }
    }
};

const speedMbps = (kind = 'pc') => read(kind) ?? DEFAULTS[kind] ?? DEFAULT_MBPS;

module.exports = { recordDownloadSpeed, speedMbps, DEFAULT_MBPS, DEFAULTS };
