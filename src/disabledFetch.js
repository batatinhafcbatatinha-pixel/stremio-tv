// The core's worker side of the addons turned off (common/disabledAddons.js):
// requests to them fail at once, without the network. Their manifest still
// loads. The page sends the list as { disabledAddons: [transportUrl] }.
const installDisabledFetch = (scope) => {
    let bases = [];
    const original = scope.fetch.bind(scope);
    scope.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : (input && input.url) || String(input);
        const off = bases.length > 0 && !/\/manifest\.json$/.test(url) && bases.some((base) => url.indexOf(base) === 0);
        return off ? Promise.reject(new TypeError('addon turned off')) : original(input, init);
    };
    scope.addEventListener('message', (event) => {
        if (!event.data || !Array.isArray(event.data.disabledAddons)) return;
        // Not for the core's own message handler.
        event.stopImmediatePropagation();
        bases = event.data.disabledAddons.filter((url) => /\/manifest\.json$/.test(url)).map((url) => url.replace(/manifest\.json$/, ''));
    });
};

module.exports = { installDisabledFetch };
