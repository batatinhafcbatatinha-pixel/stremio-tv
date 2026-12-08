// The fork's live TV addon (stremio-livetv: official free channels and their
// TV guide): when it runs on the PC of the streaming server (port 7862, next
// to the local service on 7861), the app installs it once. Removing it
// afterwards is respected. Port of the web fork's liveTvAddon.ts.
import { useEffect, useRef, useState } from 'react';
import { core } from '../core/core';

export const LIVE_TV_ADDON_ID = 'community.livetv.official';
const ADDON_PORT = 7862;
const URL_KEY = 'livetv.url';
const OFFERED_KEY = 'livetv.autoInstalled';
const RETRY_MS = 5000;
const ATTEMPTS = 4;

const read = (key) => {
    try {
        return window.localStorage.getItem(key);
    } catch (error) {
        return null;
    }
};

// The manifest URL: set by hand (`livetv.url`) or on the streaming server's
// PC. The TV's own server (127.0.0.1) has no addon next to it.
export const liveTvAddonUrl = (streamingServerUrl, configured = read(URL_KEY)) => {
    if (configured) return /\/manifest\.json$/.test(configured) ? configured : `${configured.replace(/\/+$/, '')}/manifest.json`;
    if (typeof streamingServerUrl !== 'string') return null;
    const match = /^https?:\/\/([^/:]+)/i.exec(streamingServerUrl);
    if (match === null || match[1] === '127.0.0.1' || match[1] === 'localhost') return null;
    return `http://${match[1]}:${ADDON_PORT}/manifest.json`;
};

// Once per address, and never over an installed copy.
export const shouldOfferLiveTv = (url, addons, offered = read(OFFERED_KEY)) => {
    if (url === null) return false;
    if (addons.some((addon) => addon && addon.manifest && addon.manifest.id === LIVE_TV_ADDON_ID)) return false;
    return offered !== url;
};

const fetchManifest = (url) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 4000);
    fetch(url)
        .then((response) => (response.ok ? response.json() : null))
        .then((manifest) => resolve(manifest && manifest.id === LIVE_TV_ADDON_ID ? manifest : null))
        .catch(() => resolve(null))
        .then(() => clearTimeout(timer));
});

// An install sent while the profile is still loading can be lost: it is
// marked done only once the addon shows up in the profile.
export const useLiveTvAddon = (ctx, streamingServerUrl) => {
    const addons = (ctx && ctx.profile && ctx.profile.addons) || [];
    const url = liveTvAddonUrl(streamingServerUrl);
    const installed = addons.some((addon) => addon && addon.manifest && addon.manifest.id === LIVE_TV_ADDON_ID);
    const offer = ctx !== null && ctx !== undefined && shouldOfferLiveTv(url, addons);
    const [attempt, setAttempt] = useState(0);
    const pending = useRef(null);

    useEffect(() => {
        if (!installed || pending.current === null) return;
        try {
            window.localStorage.setItem(OFFERED_KEY, pending.current);
        } catch (error) {
            // tried again next time
        }
        pending.current = null;
    }, [installed]);

    useEffect(() => {
        if (!offer || attempt >= ATTEMPTS) return undefined;
        let cancelled = false;
        let retry = null;
        fetchManifest(url).then((manifest) => {
            if (cancelled || manifest === null) return;
            pending.current = url;
            core.dispatch({ action: 'Ctx', args: { action: 'InstallAddon', args: { transportUrl: url, manifest, flags: { official: false, protected: false } } } });
            retry = setTimeout(() => setAttempt((count) => count + 1), RETRY_MS);
        });
        return () => {
            cancelled = true;
            clearTimeout(retry);
        };
    }, [offer, url, attempt]);
};
