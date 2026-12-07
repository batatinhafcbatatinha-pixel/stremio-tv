// Minimal window.webOS.service.request for the LG webOS media service, used
// by stremio-video's WebOsVideo (the same call shape as LG's webOSTV.js,
// built on the PalmServiceBridge every webOS web app has).
(function () {
    if (window.webOS && window.webOS.service) return;
    window.webOS = window.webOS || {};
    window.webOS.service = {
        request: function (uri, params) {
            params = params || {};
            var Bridge = window.PalmServiceBridge;
            var url = uri.replace(/\/$/, '') + (params.method ? '/' + params.method : '');
            if (typeof Bridge !== 'function') {
                if (params.onFailure) params.onFailure({ returnValue: false, errorCode: -1, errorText: 'PalmServiceBridge not found' });
                return null;
            }
            var bridge = new Bridge();
            var request = { bridge: bridge, cancel: function () { bridge.cancel(); } };
            bridge.onservicecallback = function (message) {
                var result;
                try {
                    result = JSON.parse(message);
                } catch (error) {
                    result = { returnValue: false, errorCode: -1, errorText: String(message) };
                }
                if (result.returnValue === false || result.errorCode !== undefined) {
                    if (params.onFailure) params.onFailure(result);
                } else if (params.onSuccess) {
                    params.onSuccess(result);
                }
                if (params.onComplete) params.onComplete(result);
            };
            var parameters = Object.assign({}, params.parameters || {});
            if (params.subscribe) parameters.subscribe = true;
            bridge.call(url, JSON.stringify(parameters));
            return request;
        },
    };
})();
