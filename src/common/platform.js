// Which TV the app runs on.
export const platformName = () => {
    if (typeof window.tizen !== 'undefined') return 'tizen';
    if (typeof window.webOS !== 'undefined' || typeof window.PalmSystem !== 'undefined') return 'webos';
    return 'web';
};

// The name stremio-video expects to pick the TV's own player (AVPlay, the
// webOS media service).
export const videoPlatform = () => ({ tizen: 'Tizen', webos: 'webOS' })[platformName()] ?? 'web';

export const exitApp = () => {
    try {
        if (window.tizen) {
            window.tizen.application.getCurrentApplication().exit();
            return;
        }
        if (window.webOS && typeof window.webOS.platformBack === 'function') {
            window.webOS.platformBack();
            return;
        }
    } catch (error) {
        // fall through
    }
    window.close();
};

// Samsung remotes only send the media keys to apps that ask for them.
export const registerKeys = () => {
    try {
        if (window.tizen && window.tizen.tvinputdevice) {
            window.tizen.tvinputdevice.registerKeyBatch(['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward', 'ChannelUp', 'ChannelDown', 'MediaTrackNext', 'MediaTrackPrevious', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Info', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
        }
    } catch (error) {
        // older models: the keys still work as arrows/enter
    }
};
