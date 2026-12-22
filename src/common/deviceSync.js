// Device sync (from the web app): the settings this fork keeps on each
// device (custom lists, intro marks, filters, extensions, avatar) travel
// between the devices of the same account through the local service
// (stremio-subgen /sync, on the PC). Library and progress already sync through
// the Stremio account. Entry by entry, the most recent change wins.

// What a person chose and the TV also uses, in the same format as the web.
const SYNCED_KEYS = [
    'lists.custom',
    'skip.marks',
    'discover.filters',
    'stremioExtensions',
    'party.avatar',
    'addons.disabled',
];

// Keys that hold one entry per title: the two copies are merged, so two
// devices playing different titles do not overwrite each other.
const MERGED_KEYS = {};

const STAMPS_KEY = 'deviceSync.stamps'; // when each key last changed here
const ENABLED_KEY = 'deviceSync.enabled';
const BACKUP_PREFIX = 'deviceSync.backup.';
const PUSH_DELAY_MS = 1500;
const PULL_EVERY_MS = 60 * 1000;
const CHANGED_EVENT = 'devicesync:changed';

const readJson = (storage, key, fallback) => {
    try {
        const value = JSON.parse(storage.getItem(key) ?? 'null');
        return value !== null && typeof value === 'object' ? value : fallback;
    } catch {
        return fallback;
    }
};

const isSyncEnabled = (storage = globalThis.localStorage) => storage?.getItem(ENABLED_KEY) !== 'false';

// The engine without timers or the window, so it can be tested.
const createDeviceSync = ({ storage, request, now = () => Date.now(), onApplied = () => undefined }) => {
    // Untouched methods, so applying a remote change is not taken for a local one.
    const setItem = Storage.prototype.setItem;
    const removeItem = Storage.prototype.removeItem;
    let stamps = readJson(storage, STAMPS_KEY, {});
    let known = {}; // updatedAt the service has, per key
    let status = { state: 'idle', at: null, error: null };

    const saveStamps = () => setItem.call(storage, STAMPS_KEY, JSON.stringify(stamps));

    const markChanged = (key) => {
        stamps = { ...stamps, [key]: now() };
        saveStamps();
    };

    const apply = (entries) => {
        const changed = [];
        SYNCED_KEYS.forEach((key) => {
            const remote = entries[key];
            if (!remote) return;
            known[key] = remote.updatedAt;
            const local = stamps[key] ?? 0;
            const current = storage.getItem(key);
            const merge = MERGED_KEYS[key];
            // Merged keys: whichever copy is newer, both are combined.
            if (merge && current !== null && remote.value !== null) {
                const merged = merge(current, remote.value);
                if (merged !== current) {
                    setItem.call(storage, key, merged);
                    changed.push(key);
                }
                // Entries only this device has go back up with the merge.
                if (merged === remote.value) stamps = { ...stamps, [key]: Math.max(local, remote.updatedAt) };
                else stamps = { ...stamps, [key]: Math.max(now(), local, remote.updatedAt + 1) };
                return;
            }
            if (remote.updatedAt <= local) return;
            if (current !== remote.value) {
                // First time this device meets the account's copy: what it
                // had is kept aside, not lost.
                if (!(key in stamps) && current !== null) setItem.call(storage, BACKUP_PREFIX + key, current);
                if (remote.value === null) removeItem.call(storage, key);
                else setItem.call(storage, key, remote.value);
                changed.push(key);
            }
            stamps = { ...stamps, [key]: remote.updatedAt };
        });
        saveStamps();
        if (changed.length > 0) onApplied(changed);
        return changed;
    };

    const pendingChanges = () => {
        const changes = {};
        SYNCED_KEYS.forEach((key) => {
            const local = stamps[key];
            if (local === undefined) {
                // Never synced: what is here goes up only if the account has none.
                if (known[key] === undefined && storage.getItem(key) !== null) {
                    changes[key] = { value: storage.getItem(key), updatedAt: now() };
                }
                return;
            }
            if (local > (known[key] ?? 0)) changes[key] = { value: storage.getItem(key), updatedAt: local };
        });
        return changes;
    };

    const sync = async () => {
        status = { ...status, state: 'syncing' };
        try {
            const pulled = await request('GET', null);
            const changed = apply(pulled.entries || {});
            const changes = pendingChanges();
            if (Object.keys(changes).length > 0) {
                Object.entries(changes).forEach(([key, entry]) => {
                    stamps = { ...stamps, [key]: entry.updatedAt };
                });
                saveStamps();
                const pushed = await request('POST', { changes });
                apply(pushed.entries || {});
            }
            status = { state: 'ok', at: now(), error: null };
            return changed;
        } catch (error) {
            status = { state: 'error', at: status.at, error: String(error?.message || error) };
            return [];
        }
    };

    return { sync, markChanged, status: () => status };
};

let running = null;

const statusListeners = new Set();
const notifyStatus = () => statusListeners.forEach((listener) => listener());

// Starts syncing for one account through one service; returns stop().
const startDeviceSync = ({ serviceUrl, account }) => {
    running?.stop();
    const storage = globalThis.localStorage;
    if (!storage || !isSyncEnabled(storage) || !serviceUrl || !/^[a-f0-9]{16,64}$/.test(account || '')) {
        running = null;
        notifyStatus();
        return () => undefined;
    }
    const url = `${serviceUrl}/sync/${account}`;
    const engine = createDeviceSync({
        storage,
        request: async (method, body) => {
            const response = await fetch(url, {
                method,
                headers: body ? { 'content-type': 'application/json' } : undefined,
                body: body ? JSON.stringify(body) : undefined,
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        },
        onApplied: (keys) => window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: { keys } })),
    });

    let pushTimer = null;
    const run = () => engine.sync().then(notifyStatus);
    const schedule = () => {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(run, PUSH_DELAY_MS);
    };

    // Every write to a synced key, whoever makes it.
    const originalSet = Storage.prototype.setItem;
    const originalRemove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (key, value) {
        originalSet.call(this, key, value);
        if (this === storage && SYNCED_KEYS.includes(key)) {
            engine.markChanged(key);
            schedule();
        }
    };
    Storage.prototype.removeItem = function (key) {
        originalRemove.call(this, key);
        if (this === storage && SYNCED_KEYS.includes(key)) {
            engine.markChanged(key);
            schedule();
        }
    };

    // Back on screen: what the others changed. Leaving (TV app closed, phone
    // locked): what changed here goes up now, not 1.5 s later.
    const onVisible = () => run();
    document.addEventListener('visibilitychange', onVisible);
    const interval = setInterval(run, PULL_EVERY_MS);
    run();

    const stop = () => {
        clearTimeout(pushTimer);
        clearInterval(interval);
        document.removeEventListener('visibilitychange', onVisible);
        Storage.prototype.setItem = originalSet;
        Storage.prototype.removeItem = originalRemove;
        if (running?.stop === stop) running = null;
        notifyStatus();
    };
    running = { stop, engine, run };
    notifyStatus();
    return stop;
};

const deviceSyncStatus = () => running ? running.engine.status() : { state: 'off', at: null, error: null };

const subscribeDeviceSync = (listener) => {
    statusListeners.add(listener);
    return () => statusListeners.delete(listener);
};

// The sync's promise, or undefined when sync is off.
const syncNow = () => running?.run();

const setSyncEnabled = (enabled) => {
    globalThis.localStorage?.setItem(ENABLED_KEY, enabled ? 'true' : 'false');
    notifyStatus();
};

export {
    SYNCED_KEYS,
    CHANGED_EVENT,
    createDeviceSync,
    startDeviceSync,
    deviceSyncStatus,
    subscribeDeviceSync,
    syncNow,
    isSyncEnabled,
    setSyncEnabled,
};
