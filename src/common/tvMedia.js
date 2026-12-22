// What the TV does by itself instead of the PC, each with its switch in
// Settings (on unless turned off): the scenes of the seek strip, the faces
// of X-Ray and the subtitle timing, for films from the TV's own server.
import { isTvServer } from './serverAddress';

const KEYS = { frames: 'tv.frames', xray: 'tv.xray', subtitles: 'tv.subtitles' };

export const readTvMedia = (name) => {
    try {
        return window.localStorage.getItem(KEYS[name]) !== 'false';
    } catch (error) {
        return true;
    }
};

export const saveTvMedia = (name, on) => {
    try {
        window.localStorage.setItem(KEYS[name], String(on));
    } catch (error) {
        // storage unavailable
    }
};

// The film's address for the app's own readers: the TV's server keeps them
// apart from the player's connections (tizen/service.js).
export const ownUrl = (url) => (url ? `${url}${url.includes('?') ? '&' : '?'}own=1` : url);

// Older TVs (LG up to 2023, Samsung up to 2022) lack the decoder.
export const canReadScenes = () => typeof Worker === 'function' && typeof VideoDecoder === 'function' && typeof OffscreenCanvas === 'function';

export const tvDoes = (name, serverUrl) => isTvServer(serverUrl) && canReadScenes() && readTvMedia(name);
