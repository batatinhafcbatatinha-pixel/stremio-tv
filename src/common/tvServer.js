// Where the TV's torrents are downloaded: on the TV itself (the app's own
// server, a webOS or Tizen service, http://127.0.0.1:11470/) or on a PC running
// Stremio's server (faster, converts formats, frame strip). The setting is
// the core's streamingServerUrl; the PC's address is remembered here so
// switching back and forth needs no typing. The Control Center fills it in
// when it installs the app (PC_SERVER_URL), from the PC it runs on.
import { useEffect } from 'react';
import { readLgCache } from './webosCache';
import { startTizenServer } from './tizenServer';
import { core } from '../core/core';
import { isTvServer } from './serverAddress';

export { TV_SERVER_URL, isTvServer, normalizeServerUrl, pcServerUrl, savePcServerUrl } from './serverAddress';

const SERVICE = 'luna://io.github.batatinha.stremiotv.service';

const canRunWebOSService = () => typeof window !== 'undefined' && typeof window.PalmServiceBridge === 'function' && window.webOS && window.webOS.service;

let subscription = null;
let listeners = [];
let state = { running: false, error: null };

const publish = (next) => {
    state = next;
    listeners.forEach((listener) => listener(state));
};

export const onTvServerState = (listener) => {
    listeners.push(listener);
    listener(state);
    return () => {
        listeners = listeners.filter((item) => item !== listener);
    };
};

// Starts the service and keeps it alive (a subscription) until stopTvServer.
const startTvServer = () => {
    if (subscription !== null || typeof window === 'undefined') return;
    if (window.tizen) {
        subscription = startTizenServer(publish, () => core.dispatch({ action: 'StreamingServer', args: { action: 'Reload' } }));
        return;
    }
    if (!canRunWebOSService()) return;
    let announced = false;
    subscription = window.webOS.service.request(SERVICE, {
        method: 'start',
        parameters: { cacheMB: readLgCache() },
        subscribe: true,
        onSuccess: (result) => {
            publish({ running: result.running === true, error: null });
            // The core asked before the server was up: ask again once it is.
            if (result.running && !announced) {
                announced = true;
                setTimeout(() => core.dispatch({ action: 'StreamingServer', args: { action: 'Reload' } }), 1500);
            }
        },
        onFailure: (result) => {
            publish({ running: false, error: result && result.errorText ? result.errorText : 'service' });
            subscription = null;
        },
    });
};

const stopTvServer = () => {
    if (subscription === null) return;
    try {
        subscription.cancel();
    } catch (error) {
        // already gone
    }
    subscription = null;
    if (canRunWebOSService()) window.webOS.service.request(SERVICE, { method: 'stop' });
    publish({ running: false, error: null });
};

// Runs the TV's server while it is the selected one.
export const useTvServer = (streamingServerUrl) => {
    const local = isTvServer(streamingServerUrl);
    useEffect(() => {
        if (local) startTvServer();
        return stopTvServer;
    }, [local]);
};
