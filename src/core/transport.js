// The core (stremio-core-web) runs in a Web Worker; this is the page side.
import Bridge from '@stremio/stremio-core-web/bridge';

const createTransport = () => {
    const worker = new Worker('scripts/worker.js');
    const bridge = new Bridge(window, worker);
    return {
        init: (args) => bridge.call(['init'], [args]),
        getState: (model) => bridge.call(['getState'], [model]),
        dispatch: (action, model) => bridge.call(['dispatch'], [action, model, location.hash]),
        encodeStream: (stream) => bridge.call(['encodeStream'], [stream]),
        decodeStream: (stream) => bridge.call(['decodeStream'], [stream]),
        analytics: (event) => bridge.call(['analytics'], [event, location.hash]),
    };
};

export default createTransport;
