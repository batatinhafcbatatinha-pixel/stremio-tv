// Stremio Extensions (the web app's, same format and API): small scripts that use parts of the app through a
// permissioned API (see docs/EXTENSIONS.md). Different from add-ons, which
// only give the app content (catalogs, streams, subtitles).

// Each permission opens a part of the API; nothing is open without one.
export const PERMISSIONS = [
    'player.read', // position, duration, paused; time/state events
    'player.control', // play, pause, seek
    'metadata.read', // what is playing: id, type, name, season, episode
    'ui.notify', // short notices on screen
    'ui.buttons', // buttons in the player
    'subtitles.add', // add subtitle tracks to the player
    'network', // fetch from the internet (otherwise blocked)
];

const ID = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const VERSION = /^\d+(\.\d+){0,3}([-+][0-9a-z.-]+)?$/i;

const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

// Checks an extension.json; `base` is where it came from (for a relative "main").
export const parseManifest = (raw, base) => {
    if (raw === null || typeof raw !== 'object') throw new Error('extension.json is not an object');
    const data = raw;
    const id = text(data.id, 64);
    if (!ID.test(id)) throw new Error('invalid "id"');
    const name = text(data.name, 60);
    if (!name) throw new Error('missing "name"');
    const version = text(data.version, 32);
    if (!VERSION.test(version)) throw new Error('invalid "version"');
    const mainPath = text(data.main, 500);
    if (!mainPath) throw new Error('missing "main"');
    let main;
    try {
        main = new URL(mainPath, base);
    } catch (error) {
        throw new Error('invalid "main"');
    }
    if (main.protocol !== 'https:' && main.protocol !== 'http:') throw new Error('"main" must be http(s)');
    const requested = Array.isArray(data.permissions) ? data.permissions : [];
    const unknown = requested.filter((permission) => PERMISSIONS.indexOf(permission) < 0);
    if (unknown.length > 0) throw new Error(`unknown permission: ${unknown.join(', ')}`);
    return {
        id,
        name,
        version,
        description: text(data.description, 300),
        main: main.href,
        permissions: Array.from(new Set(requested)),
    };
};

// API method -> permission it needs.
export const METHOD_PERMISSION = {
    'player.getState': 'player.read',
    'player.play': 'player.control',
    'player.pause': 'player.control',
    'player.seek': 'player.control',
    'meta.current': 'metadata.read',
    'ui.toast': 'ui.notify',
    'ui.addButton': 'ui.buttons',
    'ui.removeButton': 'ui.buttons',
    'subtitles.add': 'subtitles.add',
};

// Event -> permission needed to receive it.
export const EVENT_PERMISSION = {
    'player.time': 'player.read',
    'player.state': 'player.read',
    'player.ended': 'player.read',
    'meta.change': 'metadata.read',
};
