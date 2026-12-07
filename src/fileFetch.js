// Copyright (C) 2017-2026 Smart code 203358507

// TV apps (LG webOS, Samsung Tizen) run from file://, where fetch() refuses
// local files: the core's .wasm never loaded ("Failed to fetch"). XHR still
// reads them, so fetch of a file: URL goes through XHR there. Other URLs and
// the http(s) app are untouched.

const TYPES = {
    wasm: 'application/wasm',
    json: 'application/json',
    js: 'text/javascript',
    html: 'text/html',
    css: 'text/css',
};

const contentType = (pathname) => TYPES[pathname.split('.').pop().toLowerCase()] ?? 'application/octet-stream';

const requestUrl = (input) => {
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    return String(input);
};

const installFileFetch = (scope) => {
    if (!scope || !scope.location || scope.location.protocol !== 'file:') return false;
    if (typeof scope.fetch !== 'function' || typeof scope.XMLHttpRequest !== 'function' || scope.fetch.fileFetch) return false;
    const original = scope.fetch.bind(scope);
    const fileFetch = (input, init) => {
        let url;
        try {
            url = new URL(requestUrl(input), scope.location.href);
        } catch {
            return original(input, init);
        }
        if (url.protocol !== 'file:') return original(input, init);
        return new Promise((resolve, reject) => {
            const xhr = new scope.XMLHttpRequest();
            xhr.open('GET', url.href);
            xhr.responseType = 'arraybuffer';
            xhr.onload = () => {
                // file: XHR reports status 0 on success.
                const status = xhr.status === 0 ? 200 : xhr.status;
                resolve(new scope.Response(xhr.response, { status, headers: { 'Content-Type': contentType(url.pathname) } }));
            };
            xhr.onerror = () => reject(new TypeError(`Failed to fetch ${url.href}`));
            xhr.send();
        });
    };
    fileFetch.fileFetch = true;
    scope.fetch = fileFetch;
    return true;
};

module.exports = { installFileFetch, contentType };
