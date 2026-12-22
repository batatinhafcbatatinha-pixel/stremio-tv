// Frames for the seek strip, from the streaming server (ffmpeg, one frame per
// request): GET /<infoHash>/<fileIdx>/thumb.jpg?at=<s> for a torrent, or
// /thumb.jpg?from=<url>&at=<s> for any http source. Same as the web fork.
// Servers without ffmpeg (the one inside LG TVs) answer 500: the strip then
// turns itself off and only the time shows.

// A frame stands for this much video: the strip shows the scene at most a
// second off.
export const BUCKET_MS = 2000;

const isHttpUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);

export const frameUrlFactory = (stream, serverUrl) => {
    if (!stream || !isHttpUrl(serverUrl)) return null;
    // ffmpeg on the server cannot send the add-on's request headers.
    if (stream.behaviorHints && stream.behaviorHints.proxyHeaders) return null;
    const server = serverUrl.replace(/\/+$/, '');
    if (typeof stream.infoHash === 'string' && /^[0-9a-f]{40}$/i.test(stream.infoHash) && typeof stream.fileIdx === 'number' && stream.fileIdx >= 0) {
        const base = `${server}/${stream.infoHash.toLowerCase()}/${stream.fileIdx}/thumb.jpg`;
        return (seconds) => `${base}?at=${seconds}`;
    }
    const streaming = stream.deepLinks && stream.deepLinks.externalPlayer ? stream.deepLinks.externalPlayer.streaming : null;
    const source = isHttpUrl(streaming) ? streaming : typeof stream.ytId !== 'string' && isHttpUrl(stream.url) ? stream.url : null;
    if (source === null) return null;
    const from = encodeURIComponent(source);
    return (seconds) => `${server}/thumb.jpg?from=${from}&at=${seconds}`;
};

// "On this TV" with a torrent: the strip's frames come from the PC's server
// (Player.js), which opened the torrent only at the first frame (12.4 s on
// the Samsung). Its /create when the player opens lets it find peers and the
// metadata meanwhile; it downloads nothing until a frame is asked for.
export const warmTorrent = (stream, serverUrl) => {
    if (!stream || typeof stream.infoHash !== 'string' || !/^[0-9a-f]{40}$/i.test(stream.infoHash) || !isHttpUrl(serverUrl)) return null;
    const infoHash = stream.infoHash.toLowerCase();
    const trackers = (Array.isArray(stream.sources) ? stream.sources : [])
        .filter((source) => typeof source === 'string')
        .map((source) => (/^(tracker|dht):/.test(source) ? source : `tracker:${source}`));
    const sources = [`dht:${infoHash}`].concat(trackers).filter((source, index, all) => all.indexOf(source) === index);
    return fetch(`${serverUrl.replace(/\/+$/, '')}/${infoHash}/create`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ torrent: { infoHash }, peerSearch: { sources, min: 40, max: 200 }, guessFileIdx: false }),
    }).catch(() => null);
};

// The scene strip goes to the chosen point by itself after this long without a key.
const AUTO_SEEK_MS = 2000;
// ...but not before the target's scene has been on screen this long, when a
// server that answers can cut frames: a torrent frame takes ~2 s, so the strip
// never showed for a number key (round 4). At most AUTO_SEEK_CAP_MS.
const FRAME_LOOK_MS = 1200;
const AUTO_SEEK_CAP_MS = 8000;

// waited: ms since the last key; shown: ms the target's scene has been on
// screen, null when it is not; expected: whether it can still come.
export const autoSeekDue = (waited, shown, expected) =>
    waited >= AUTO_SEEK_CAP_MS || (waited >= AUTO_SEEK_MS && (!expected || (shown !== null && shown >= FRAME_LOOK_MS)));

export const toBucket = (time) => Math.max(0, Math.floor(time / BUCKET_MS) * BUCKET_MS);

// The scenes shown while seeking: one step before, the target, one after
// (at least 10 s apart), inside the video.
export const stripTimes = (time, step, duration) => {
    const gap = Math.max(10000, step || 0);
    const inside = (value) => value >= 0 && (!(duration > 0) || value < duration);
    return [time - gap, time, time + gap].map((value) => (inside(value) ? value : null));
};

// Frames fetched in the background during playback, one a minute: ahead of
// `time` first, then behind. Each takes seconds on the server, so seeking
// later finds a near frame ready.
export const BACKGROUND_STEP = 60000;
export const backgroundTimes = (time, duration) => {
    if (!(duration > 0)) return [];
    const from = Math.floor((time > 0 ? time : 0) / BACKGROUND_STEP) * BACKGROUND_STEP;
    const ahead = [];
    for (let value = from + BACKGROUND_STEP; value < duration; value += BACKGROUND_STEP) ahead.push(value);
    const behind = [];
    for (let value = from; value >= 0; value -= BACKGROUND_STEP) behind.push(value);
    return ahead.concat(behind);
};
