// Addons turned off: they stay in the account, but the app asks nothing of
// them (coreWorker.js refuses the requests) and hides what they had already
// answered. The phone keeps the same list under the same key, so device sync
// carries it.
import { CHANGED_EVENT } from './deviceSync';

export const DISABLED_KEY = 'addons.disabled';

const listeners = new Set();
let saved = null;

export const disabledAddons = () => {
    if (saved === null) {
        try {
            const value = JSON.parse(window.localStorage.getItem(DISABLED_KEY) || '[]');
            saved = Array.isArray(value) ? value.filter((url) => typeof url === 'string') : [];
        } catch (error) {
            saved = [];
        }
    }
    return saved;
};

export const isAddonDisabled = (transportUrl) => disabledAddons().indexOf(transportUrl) !== -1;

const changed = () => {
    saved = null;
    listeners.forEach((listener) => listener(disabledAddons()));
};

export const setAddonDisabled = (transportUrl, disabled) => {
    const others = disabledAddons().filter((url) => url !== transportUrl);
    try {
        window.localStorage.setItem(DISABLED_KEY, JSON.stringify(disabled ? others.concat(transportUrl) : others));
    } catch (error) {
        // storage unavailable
    }
    changed();
};

export const onDisabledAddons = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

// Turned off on another device.
window.addEventListener(CHANGED_EVENT, (event) => {
    if (event.detail.keys.indexOf(DISABLED_KEY) !== -1) changed();
});

// Sources and catalogs a model still holds from an addon turned off.
export const withoutDisabled = (model, state) => {
    const off = disabledAddons();
    if (off.length === 0 || !state) return state;
    const isOff = (item) => Boolean(item && item.addon && off.indexOf(item.addon.transportUrl) !== -1);
    if (model === 'meta_details' && Array.isArray(state.streams) && state.streams.some(isOff)) {
        // Kept as failed: with no group at all the page would wait for sources.
        return { ...state, streams: state.streams.map((group) => (isOff(group) ? { ...group, content: { type: 'Err', content: 'addon turned off' } } : group)) };
    }
    if (model === 'discover' && state.selectable && Array.isArray(state.selectable.catalogs) && state.selectable.catalogs.some(isOff)) {
        return { ...state, selectable: { ...state.selectable, catalogs: state.selectable.catalogs.filter((catalog) => !isOff(catalog)) } };
    }
    return state;
};
