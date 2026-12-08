// Samsung voice (Bixby / the remote's microphone) through
// webapis.voiceinteraction, on TVs from 2021 on: "search Interstellar" opens
// the search; play, pause, stop, forward, rewind, next and previous press the
// same keys as the remote. Elsewhere (LG, older Samsungs) nothing is set up:
// the TV's own voice keyboard types into the search field.

export const COMMAND_KEYS = {
    onplay: { key: 'MediaPlay', keyCode: 415 },
    onpause: { key: 'MediaPause', keyCode: 19 },
    onstop: { key: 'MediaStop', keyCode: 413 },
    onfastforward: { key: 'MediaFastForward', keyCode: 417 },
    onrewind: { key: 'MediaRewind', keyCode: 412 },
    onnext: { key: 'MediaTrackNext', keyCode: 10233 },
    onprevious: { key: 'MediaTrackPrevious', keyCode: 10232 },
};

// What the TV is told about the current screen.
export const voiceState = (hash) => {
    if (/^#\/player\//.test(hash)) return 'Player';
    if (/^#\/(search|discover|library|live)/.test(hash)) return 'List';
    return 'None';
};

export const searchHash = (term) => {
    const text = typeof term === 'string' ? term.trim() : '';
    return text.length > 0 ? `#/search?search=${encodeURIComponent(text)}` : null;
};

const pressKey = ({ key, keyCode }, doc) => {
    ['keydown', 'keyup'].forEach((type) => {
        const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
        Object.defineProperty(event, 'keyCode', { get: () => keyCode });
        Object.defineProperty(event, 'which', { get: () => keyCode });
        (doc.activeElement || doc.body).dispatchEvent(event);
    });
};

// Registers the callbacks; false where the API is missing.
export const registerVoice = (win = window) => {
    const voice = win.webapis && win.webapis.voiceinteraction;
    if (!voice || typeof voice.setCallback !== 'function') return false;
    const callbacks = {
        onupdatestate: () => voiceState(win.location.hash),
        onsearch: (searchTerm) => {
            let text = searchTerm;
            try {
                text = voice.getDataFromSearchTerm(searchTerm, 'SEARCH_TERM_UTTERANCE') || searchTerm;
            } catch (error) {
                // a plain string on some firmware
            }
            const hash = searchHash(text);
            if (hash === null) return false;
            win.location.hash = hash;
            return true;
        },
    };
    Object.keys(COMMAND_KEYS).forEach((name) => {
        callbacks[name] = () => {
            pressKey(COMMAND_KEYS[name], win.document);
            return true;
        };
    });
    try {
        voice.setCallback(callbacks);
        voice.listen();
        return true;
    } catch (error) {
        return false;
    }
};
