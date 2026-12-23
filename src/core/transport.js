// The core (stremio-core-web) runs in a Web Worker; this is the page side.
import Bridge from '@stremio/stremio-core-web/bridge';
import { disabledAddons, onDisabledAddons, withoutDisabled } from '../common/disabledAddons';
import { addonAnswered } from '../common/failingAddons';

const createTransport = () => {
    // Started by index.html before this script loaded, when it could be.
    const worker = window.coreWorker || new Worker('scripts/worker.js');
    window.coreWorker = null;
    const bridge = new Bridge(window, worker);
    // Before the core asks the addons for anything.
    worker.postMessage({ disabledAddons: disabledAddons() });
    worker.addEventListener('message', ({ data }) => data && data.addonAnswer && addonAnswered(data.addonAnswer));
    onDisabledAddons((list) => worker.postMessage({ disabledAddons: list }));
    return {
        init: (args) => bridge.call(['init'], [args]),
        getState: (model) => bridge.call(['getState'], [model]).then((state) => withoutDisabled(model, state)),
        dispatch: (action, model) => bridge.call(['dispatch'], [action, model, location.hash]),
        encodeStream: (stream) => bridge.call(['encodeStream'], [stream]),
        decodeStream: (stream) => bridge.call(['decodeStream'], [stream]),
        analytics: (event) => bridge.call(['analytics'], [event, location.hash]),
    };
};

export default createTransport;
