// The `stremio` object an extension sees. Kept as plain text (not a function
// turned into text) so the build's transpiling never puts helpers in it that
// would not exist inside the isolated frame.
const SDK = `
(function () {
    var seq = 0, pending = {}, handlers = {};
    function call(method) {
        var args = Array.prototype.slice.call(arguments, 1);
        return new Promise(function (resolve, reject) {
            var id = ++seq;
            pending[id] = { resolve: resolve, reject: reject };
            parent.postMessage({ stremioExtension: 1, type: 'call', id: id, method: method, args: args }, '*');
        });
    }
    function on(name, handler) {
        (handlers[name] = handlers[name] || []).push(handler);
        if (name.indexOf('button:') !== 0) call('subscribe', name).catch(function (error) { console.warn('[extension]', error.message); });
        return function () {
            handlers[name] = (handlers[name] || []).filter(function (h) { return h !== handler; });
        };
    }
    window.addEventListener('message', function (event) {
        var m = event.data;
        if (event.source !== parent || !m || m.stremioExtension !== 1) return;
        if (m.type === 'result' && pending[m.id]) {
            var p = pending[m.id];
            delete pending[m.id];
            if (m.error) p.reject(new Error(m.error)); else p.resolve(m.value);
        } else if (m.type === 'event') {
            (handlers[m.name] || []).forEach(function (h) {
                try { h(m.data); } catch (error) { console.error('[extension]', error); }
            });
        }
    });
    var buttons = 0;
    window.stremio = Object.freeze({
        player: Object.freeze({
            getState: function () { return call('player.getState'); },
            play: function () { return call('player.play'); },
            pause: function () { return call('player.pause'); },
            seek: function (seconds) { return call('player.seek', seconds); },
            on: function (name, handler) { return on('player.' + name, handler); }
        }),
        meta: Object.freeze({
            current: function () { return call('meta.current'); },
            on: function (name, handler) { return on('meta.' + name, handler); }
        }),
        ui: Object.freeze({
            toast: function (title, message) { return call('ui.toast', title, message); },
            addButton: function (options, onClick) {
                var id = 'b' + (++buttons);
                on('button:' + id, onClick);
                return call('ui.addButton', { id: id, label: options && options.label }).then(function () {
                    return { remove: function () { return call('ui.removeButton', id); } };
                });
            }
        }),
        subtitles: Object.freeze({
            add: function (track) { return call('subtitles.add', track); }
        })
    });
})();
`;

// Nothing inside the frame may close the script tag early.
const inline = (code) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

// The whole page of one extension: no access to the app (opaque origin), and
// no network unless it has the permission.
export const extensionDocument = (extension) => {
    const connect = extension.granted.includes('network') ? '*' : '\'none\'';
    const csp = `default-src 'none'; script-src 'unsafe-inline'; connect-src ${connect}`;
    return '<!DOCTYPE html><html><head><meta charset="utf-8">'
        + `<meta http-equiv="Content-Security-Policy" content="${csp}">`
        + `</head><body><script>${inline(SDK)}</script>`
        + `<script>${inline(extension.code)}\n//# sourceURL=extension:${encodeURIComponent(extension.manifest.id)}</script>`
        + '</body></html>';
};
