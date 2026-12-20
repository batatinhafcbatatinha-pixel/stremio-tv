export const LG_CACHE_MB = [0, 200, 500, 1000, 2000];
const key = 'tv.webosCacheMB';

export function readLgCache() {
    try {
        const value = Number(window.localStorage.getItem(key));
        return LG_CACHE_MB.includes(value) ? value : 0;
    } catch (_) {
        return 0;
    }
}

export function saveLgCache(value) {
    if (!LG_CACHE_MB.includes(value)) return;
    window.localStorage.setItem(key, String(value));
    window.webOS.service.request('luna://io.github.batatinha.stremiotv.service', {
        method: 'cache', parameters: { cacheMB: value },
    });
}
