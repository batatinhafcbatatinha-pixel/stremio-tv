// Installed extensions, kept on the TV under the same key as the web app,
// so device sync brings the ones installed on the phone or the PC.
import { parseManifest } from './manifest';
import { CHANGED_EVENT } from '../deviceSync';

const KEY = 'stremioExtensions';
const MAX_CODE = 512 * 1024;

const listeners = new Set();
let cache = null;

const read = () => {
    if (cache !== null) return cache;
    try {
        const value = JSON.parse(window.localStorage.getItem(KEY) || '[]');
        cache = Array.isArray(value) ? value.filter((item) => item && item.manifest && typeof item.code === 'string') : [];
    } catch (error) {
        cache = [];
    }
    return cache;
};

const write = (list) => {
    cache = list;
    try {
        window.localStorage.setItem(KEY, JSON.stringify(list));
    } catch (error) {
        // full storage: still works until the app closes
    }
    listeners.forEach((listener) => listener());
};

export const listExtensions = () => read();

if (typeof window !== 'undefined') {
    window.addEventListener(CHANGED_EVENT, (event) => {
        const keys = (event.detail && event.detail.keys) || [];
        if (keys.indexOf(KEY) >= 0) {
            cache = null;
            listeners.forEach((listener) => listener());
        }
    });
}

export const subscribeExtensions = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

const fetchText = (url) => fetch(url, { cache: 'no-store' }).then((response) => {
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.text();
});

// Downloads an extension; nothing is installed until it is approved.
export const prepareInstall = (input) => {
    let url;
    try {
        url = new URL(String(input).trim());
    } catch (error) {
        return Promise.reject(new Error('invalid URL'));
    }
    if (!/\.json$/.test(url.pathname)) url = new URL('extension.json', /\/$/.test(url.href) ? url.href : `${url.href}/`);
    return fetchText(url.href)
        .then((text) => {
            try {
                return JSON.parse(text);
            } catch (error) {
                throw new Error('extension.json is not JSON');
            }
        })
        .then((raw) => {
            const manifest = parseManifest(raw, url.href);
            return fetchText(manifest.main).then((code) => {
                if (code.length > MAX_CODE) throw new Error('script too large');
                return { url: url.href, manifest, code, update: read().some((item) => item.manifest.id === manifest.id) };
            });
        });
};

export const confirmInstall = (pending) => {
    const previous = read().find((item) => item.manifest.id === pending.manifest.id);
    write(read().filter((item) => item.manifest.id !== pending.manifest.id).concat([{
        url: pending.url,
        manifest: pending.manifest,
        code: pending.code,
        granted: pending.manifest.permissions,
        enabled: previous ? previous.enabled : true,
        installedAt: previous ? previous.installedAt : Date.now(),
    }]));
};

export const setExtensionEnabled = (id, enabled) => {
    write(read().map((item) => (item.manifest.id === id ? { ...item, enabled } : item)));
};

export const removeExtension = (id) => {
    write(read().filter((item) => item.manifest.id !== id));
};

export const resetExtensionsCache = () => {
    cache = null;
};
