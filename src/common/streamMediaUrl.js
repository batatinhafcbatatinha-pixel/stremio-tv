// The address the streaming server's ffmpeg (or the companion) can read the
// media from. Same as the web fork.
export const isHttpUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);

export const streamMediaUrl = (stream, serverUrl) => {
    if (!stream || (stream.behaviorHints && stream.behaviorHints.proxyHeaders)) return null;
    const streaming = stream.deepLinks && stream.deepLinks.externalPlayer ? stream.deepLinks.externalPlayer.streaming : null;
    if (isHttpUrl(streaming)) return streaming;
    if (isHttpUrl(serverUrl) && typeof stream.infoHash === 'string' && /^[0-9a-f]{40}$/i.test(stream.infoHash)) {
        const fileIdx = typeof stream.fileIdx === 'number' && stream.fileIdx >= 0 ? stream.fileIdx : -1;
        return `${serverUrl.replace(/\/+$/, '')}/${stream.infoHash.toLowerCase()}/${fileIdx}`;
    }
    return typeof stream.ytId !== 'string' && isHttpUrl(stream.url) ? stream.url : null;
};
