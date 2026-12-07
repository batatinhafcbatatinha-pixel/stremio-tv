// One core for the whole app: the transport plus listeners for its events.
import createTransport from './transport';

const stateListeners = new Set();
const eventListeners = new Set();

let transport = null;

export const startCore = (appInfo) => {
    transport = createTransport();
    window.onCoreEvent = ({ name, args }) => {
        if (name === 'NewState') stateListeners.forEach((listener) => listener(args));
        if (name === 'CoreEvent') eventListeners.forEach((listener) => listener(args.event, args.args));
    };
    return transport.init(appInfo).then(() => {
        // Tools (tvsetup.js) log in and pick the server through window.core.
        window.core = transport;
        return transport;
    });
};

export const core = {
    get transport() {
        return transport;
    },
    dispatch: (action, model) => transport.dispatch(action, model),
    getState: (model) => transport.getState(model),
    onState(listener) {
        stateListeners.add(listener);
        return () => stateListeners.delete(listener);
    },
    onEvent(listener) {
        eventListeners.add(listener);
        return () => eventListeners.delete(listener);
    },
};
