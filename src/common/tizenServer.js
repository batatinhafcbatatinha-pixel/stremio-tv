import { TV_SERVER_URL } from './serverAddress';
import cache from '../../tizen/cache.json';

export const TV_CACHE_CHOICES = cache.choices;
export const DEFAULT_TV_CACHE = cache.defaultMiB;
const cacheKey = 'tv.cacheMiB';

export function readTvCache() {
    try {
        const value = Number(window.localStorage.getItem(cacheKey));
        if (TV_CACHE_CHOICES.includes(value)) return value;
    } catch (_) {
        // Storage is unavailable on some devices.
    }
    return DEFAULT_TV_CACHE;
}

function applyCache(value) {
    const request = new XMLHttpRequest();
    request.open('POST', TV_SERVER_URL + 'tv-cache/' + value);
    request.timeout = 3000;
    request.send();
}

export function saveTvCache(value) {
    if (!TV_CACHE_CHOICES.includes(value)) return;
    window.localStorage.setItem(cacheKey, String(value));
    applyCache(value);
}

// Launch success only means Tizen accepted the request. Wait for the actual
// HTTP listener before asking the core to reload its streaming settings.
export function startTizenServer(publish, reload) {
    let cancelled = false;
    let timer;
    let request;
    let running = false;
    let attempts = 0;

    function failed(error) {
        if (cancelled) return;
        publish({ running: false, error: error && error.message || 'service' });
        timer = setTimeout(launch, 5000);
    }

    function probe() {
        if (cancelled) return;
        request = new XMLHttpRequest();
        request.open('GET', TV_SERVER_URL + 'settings');
        request.timeout = 1500;
        request.responseType = 'json';
        request.onloadend = () => {
            if (cancelled) return;
            const values = request.response && request.response.values;
            if (request.status === 200 && values && /^tv-tizen-/.test(values.serverVersion)) {
                const budget = readTvCache();
                if (values.tvCacheMiB && values.tvCacheMiB !== budget) applyCache(budget);
                if (!running) {
                    running = true;
                    publish({ running, error: null });
                    reload();
                }
                timer = setTimeout(probe, 20000);
            } else if (running) {
                running = false;
                publish({ running, error: null });
                launch();
            } else if (++attempts < 40) {
                timer = setTimeout(probe, 500);
            } else failed();
        };
        request.send();
    }

    function launch() {
        attempts = 0;
        try {
            const { application, ApplicationControl } = window.tizen;
            const id = application.getCurrentApplication().appInfo.packageId + '.StreamingService';
            application.launchAppControl(new ApplicationControl('http://tizen.org/appcontrol/operation/service'), id, probe, failed);
        } catch (error) {
            failed(error);
        }
    }

    launch();
    return {
        cancel() {
            cancelled = true;
            clearTimeout(timer);
            if (request) request.abort();
            if (running) {
                const release = new XMLHttpRequest();
                release.open('POST', TV_SERVER_URL + 'release');
                release.send();
            }
        },
    };
}
