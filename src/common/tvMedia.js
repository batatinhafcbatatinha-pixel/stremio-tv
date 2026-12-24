// What the TV does by itself instead of the PC, each with its switch in
// Settings (on unless turned off, but see startsOn): the scenes of the seek strip, the faces
// of X-Ray, the subtitle timing and the intros, for films from the TV's own server.
import { isTvServer } from './serverAddress';

const KEYS = { frames: 'tv.frames', xray: 'tv.xray', subtitles: 'tv.subtitles', intro: 'tv.intro' };

// The face models took about 500 MB while loading on an LG with 1 GB: webOS
// ended the app, and once the whole TV restarted. X-Ray starts off on such TVs
// (they report 1; the Samsung where it works reports 2) and can be turned on.
const startsOn = (name) => name !== 'xray' || !(navigator.deviceMemory <= 1);

export const readTvMedia = (name) => {
    try {
        const saved = window.localStorage.getItem(KEYS[name]);
        return saved === null ? startsOn(name) : saved !== 'false';
    } catch (error) {
        return startsOn(name);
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
