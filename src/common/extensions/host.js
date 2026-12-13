import { EVENT_PERMISSION, METHOD_PERMISSION } from './manifest';
import { extensionDocument } from './sdk';
import { listExtensions, subscribeExtensions } from './store';

// What the app gives the extensions (player, meta, ui, subtitles): parts of
// the app register these while they exist (the player only while playing).

const TOAST_GAP_MS = 3000;
const MAX_BUTTONS = 3;

export class ExtensionHost {
    constructor() {
        this.running = new Map();
        this.providers = {};
        this.buttons = new Map();
        this.buttonListeners = new Set();
        this.stopStore = null;
        this.container = null;
        this.onMessage = this.onMessage.bind(this);
    }

    start(doc = document) {
        if (this.stopStore !== null) return;
        this.container = doc.createElement('div');
        this.container.setAttribute('aria-hidden', 'true');
        this.container.style.display = 'none';
        doc.body.appendChild(this.container);
        window.addEventListener('message', this.onMessage);
        this.stopStore = subscribeExtensions(() => this.sync());
        this.sync();
    }

    stop() {
        if (this.stopStore) this.stopStore();
        this.stopStore = null;
        window.removeEventListener('message', this.onMessage);
        Array.from(this.running.keys()).forEach((id) => this.unload(id));
        if (this.container) this.container.remove();
        this.container = null;
    }

    provide(name, provider) {
        this.providers[name] = provider;
        return () => {
            if (this.providers[name] === provider) delete this.providers[name];
        };
    }

    // Sends an event to the extensions that asked for it and may see it.
    emit(name, data) {
        const permission = EVENT_PERMISSION[name];
        this.running.forEach((item) => {
            if (item.subscriptions.has(name) && permission && item.extension.granted.includes(permission)) {
                this.post(item, { type: 'event', name, data });
            }
        });
    }

    listButtons() {
        return Array.from(this.buttons.values());
    }

    subscribeButtons(listener) {
        this.buttonListeners.add(listener);
        return () => {
            this.buttonListeners.delete(listener);
        };
    }

    clickButton(key) {
        const button = this.buttons.get(key);
        const item = button && this.running.get(button.extensionId);
        if (button && item) this.post(item, { type: 'event', name: `button:${key.split('/')[1]}`, data: null });
    }

    sync() {
        const wanted = new Map(listExtensions().filter((item) => item.enabled).map((item) => [item.manifest.id, item]));
        Array.from(this.running.keys()).forEach((id) => {
            const now = wanted.get(id);
            const item = this.running.get(id);
            // Changed code or permissions: start again from zero.
            if (!now || !item || now.code !== item.extension.code || now.granted.join() !== item.extension.granted.join()) this.unload(id);
        });
        wanted.forEach((extension, id) => {
            if (!this.running.has(id)) this.load(extension);
        });
    }

    // Exposed for tests (no frame).
    load(extension, withFrame = true) {
        let frame = null;
        if (withFrame && this.container !== null) {
            frame = this.container.ownerDocument.createElement('iframe');
            // allow-scripts only: an opaque origin, no access to the app, its
            // storage or the account; it only talks through postMessage.
            frame.setAttribute('sandbox', 'allow-scripts');
            frame.setAttribute('title', extension.manifest.name);
            frame.srcdoc = extensionDocument(extension);
            this.container.appendChild(frame);
        }
        const item = { extension, frame, subscriptions: new Set(), lastToast: 0 };
        this.running.set(extension.manifest.id, item);
        return item;
    }

    unload(id) {
        const item = this.running.get(id);
        if (item && item.frame) item.frame.remove();
        this.running.delete(id);
        let changed = false;
        this.buttons.forEach((button, key) => {
            if (button.extensionId === id) {
                this.buttons.delete(key);
                changed = true;
            }
        });
        if (changed) this.buttonListeners.forEach((listener) => listener());
    }

    post(item, message) {
        // The frame's origin is opaque, so "*" is the only target there is.
        if (item.frame && item.frame.contentWindow) item.frame.contentWindow.postMessage({ stremioExtension: 1, ...message }, '*');
    }

    onMessage(event) {
        const message = event.data;
        if (!message || message.stremioExtension !== 1 || message.type !== 'call') return;
        const item = Array.from(this.running.values()).find((running) => running.frame !== null && running.frame.contentWindow === event.source);
        if (!item) return;
        Promise.resolve()
            .then(() => this.call(item, String(message.method), Array.isArray(message.args) ? message.args : []))
            .then(
                (value) => this.post(item, { type: 'result', id: message.id, value: value === undefined ? null : value }),
                (error) => this.post(item, { type: 'result', id: message.id, error: error.message || 'error' }),
            );
    }

    // Every call goes through here: the permission first, then the arguments.
    call(item, method, args) {
        const { extension } = item;
        if (method === 'subscribe') {
            const name = String(args[0]);
            const permission = EVENT_PERMISSION[name];
            if (!permission) throw new Error(`unknown event: ${name}`);
            if (!extension.granted.includes(permission)) throw new Error(`permission "${permission}" not granted`);
            item.subscriptions.add(name);
            return true;
        }
        const permission = METHOD_PERMISSION[method];
        if (!permission) throw new Error(`unknown method: ${method}`);
        if (!extension.granted.includes(permission)) throw new Error(`permission "${permission}" not granted`);
        const name = extension.manifest.name;
        switch (method) {
            case 'player.getState':
                return this.need('player').getState();
            case 'player.play':
                return this.need('player').play();
            case 'player.pause':
                return this.need('player').pause();
            case 'player.seek': {
                const seconds = Number(args[0]);
                if (!Number.isFinite(seconds) || seconds < 0) throw new Error('seek: seconds must be a number >= 0');
                return this.need('player').seek(seconds);
            }
            case 'meta.current':
                return this.providers.meta ? this.providers.meta.current() : null;
            case 'ui.toast': {
                const now = Date.now();
                if (now - item.lastToast < TOAST_GAP_MS) throw new Error('toast: too many, wait a little');
                item.lastToast = now;
                return this.need('ui').toast(String(args[0] ?? '').slice(0, 80), String(args[1] ?? '').slice(0, 200), name);
            }
            case 'ui.addButton': {
                const options = (args[0] ?? {});
                const label = String(options.label ?? '').trim().slice(0, 24);
                const id = String(options.id ?? '');
                if (!label || !/^b\d+$/.test(id)) throw new Error('addButton: a label is needed');
                if (this.listButtons().filter((button) => button.extensionId === extension.manifest.id).length >= MAX_BUTTONS) {
                    throw new Error(`addButton: at most ${MAX_BUTTONS} buttons`);
                }
                const key = `${extension.manifest.id}/${id}`;
                this.buttons.set(key, { key, extensionId: extension.manifest.id, extensionName: name, label });
                this.buttonListeners.forEach((listener) => listener());
                return true;
            }
            case 'ui.removeButton': {
                this.buttons.delete(`${extension.manifest.id}/${String(args[0])}`);
                this.buttonListeners.forEach((listener) => listener());
                return true;
            }
            case 'subtitles.add': {
                const track = (args[0] ?? {});
                let url;
                try {
                    url = new URL(String(track.url));
                } catch (error) {
                    throw new Error('subtitles.add: invalid url');
                }
                if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('subtitles.add: url must be http(s)');
                const lang = String(track.lang ?? 'und').slice(0, 12);
                const label = String(track.label ?? lang).slice(0, 60);
                return this.need('subtitles').add({ url: url.href, lang, label }, name);
            }
            default:
                throw new Error(`unknown method: ${method}`);
        }
    }

    need(name) {
        const provider = this.providers[name];
        if (!provider) throw new Error(name === 'player' || name === 'subtitles' ? 'nothing is playing' : `${name} unavailable`);
        return provider;
    }
}

export const extensionHost = new ExtensionHost();
