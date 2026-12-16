// Streaming server addresses: the TV's own (127.0.0.1) and the PC's, kept
// here so switching back and forth needs no typing. The Control Center fills
// the PC's in when it installs the app (PC_SERVER_URL), from the PC it runs on.
export const TV_SERVER_URL = 'http://127.0.0.1:11470/';
const PC_KEY = 'tv.pcServerUrl';

export const isTvServer = (url) => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(typeof url === 'string' ? url : '');

export const normalizeServerUrl = (value) => {
    const url = String(value || '').trim();
    if (!/^https?:\/\/[^/\s]+/i.test(url)) return null;
    return url.replace(/\/*$/, '/');
};

// The PC address last used here, else the one the Control Center built in.
export const pcServerUrl = () => {
    try {
        const saved = window.localStorage.getItem(PC_KEY);
        if (saved) return saved;
    } catch (error) {
        // storage unavailable
    }
    return normalizeServerUrl(process.env.PC_SERVER_URL);
};

export const savePcServerUrl = (url) => {
    try {
        window.localStorage.setItem(PC_KEY, url);
    } catch (error) {
        // storage unavailable
    }
};
