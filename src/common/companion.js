// The local companion service (stremio-subgen): media analysis (skip
// detection, small frames), watch parties. It runs on the PC of the
// streaming server (port 7861), reached over the LAN like that server.
// Same rule as the web fork; `subgen.url` in storage overrides it.
const SERVICE_URL_KEY = 'subgen.url';
const SERVICE_PORT = 7861;

export const companionServiceUrl = (streamingServerUrl) => {
    try {
        const configured = window.localStorage.getItem(SERVICE_URL_KEY);
        if (configured) return configured.replace(/\/+$/, '');
    } catch (error) {
        // storage unavailable
    }
    if (typeof streamingServerUrl !== 'string') return null;
    const match = /^https?:\/\/([^/:]+)/i.exec(streamingServerUrl);
    if (match === null) return null;
    // The TV's own server (127.0.0.1) has no companion next to it.
    if (match[1] === '127.0.0.1' || match[1] === 'localhost') return null;
    return `http://${match[1]}:${SERVICE_PORT}`;
};
