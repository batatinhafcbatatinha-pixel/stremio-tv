// The core's worker side of the addons turned off (common/disabledAddons.js):
// requests to them fail at once, without the network. Their manifest still
// loads. The page sends the list as { disabledAddons: [transportUrl] }.
//
// It also tells the page how each addon answered, as { addonAnswer: { base, ok } }
// (common/failingAddons.js): only from what the app asks anyway.
const ADDON_REQUEST = /^([^?]*\/)(?:addon_catalog|catalog|meta|stream|subtitles)\/[^?]*\.json(?:\?|$)/;
// A request that got no answer counts against the addon only when something
// else answered lately: otherwise it is the connection that is down.
const ONLINE_MS = 5 * 60000;

// Whether the addon works; null when the answer does not tell (404 is how
// some say they have nothing for a title). A web page is not an addon.
const works = (response) => {
    const type = response.headers ? response.headers.get('content-type') : '';
    if (/html/i.test(type || '')) return false;
    if (response.status === 404) return null;
    return !(response.status >= 400);
};

const installDisabledFetch = (scope) => {
    let bases = [];
    let answeredAt = 0;
    const watch = (url, answer) => {
        const match = ADDON_REQUEST.exec(url);
        const tell = (ok) => match && ok !== null && scope.postMessage({ addonAnswer: { base: match[1], ok } });
        answer.then((response) => {
            answeredAt = Date.now();
            tell(works(response));
        }, (error) => {
            if (!(error && error.name === 'AbortError') && Date.now() - answeredAt < ONLINE_MS) tell(false);
        });
        return answer;
    };
    const original = scope.fetch.bind(scope);
    scope.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : (input && input.url) || String(input);
        const off = bases.length > 0 && !/\/manifest\.json$/.test(url) && bases.some((base) => url.indexOf(base) === 0);
        return off ? Promise.reject(new TypeError('addon turned off')) : watch(url, original(input, init));
    };
    scope.addEventListener('message', (event) => {
        if (!event.data || !Array.isArray(event.data.disabledAddons)) return;
        // Not for the core's own message handler.
        event.stopImmediatePropagation();
        bases = event.data.disabledAddons.filter((url) => /\/manifest\.json$/.test(url)).map((url) => url.replace(/manifest\.json$/, ''));
    });
};

module.exports = { installDisabledFetch };
