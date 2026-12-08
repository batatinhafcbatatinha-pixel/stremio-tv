// Copyright (C) 2017-2026 Smart code 203358507

// Watch party: players in a room (on the companion service) follow each
// other's play, pause and position. Pure helpers, so the sync rules are
// testable; the socket lives in useWatchParty.

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DRIFT_MS = 2000;

const roomCode = (random = Math.random) => Array.from({ length: 6 }, () => ROOM_ALPHABET[Math.floor(random() * ROOM_ALPHABET.length)]).join('');

const validRoom = (room) => typeof room === 'string' && /^[A-Za-z0-9-]{3,32}$/.test(room);

// `#/player/...?party=CODE` joins a room.
const partyFromHash = (hash) => {
    const query = typeof hash === 'string' && hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
    const room = new URLSearchParams(query).get('party');
    return validRoom(room) ? room.toUpperCase() : null;
};

const hashWithParty = (hash, room, server = null) => {
    const [path, query = ''] = (hash || '').split('?');
    const params = new URLSearchParams(query);
    if (room === null) params.delete('party');
    else params.set('party', room);
    if (room === null || server === null) params.delete('partyServer');
    else params.set('partyServer', server);
    const rest = params.toString();
    return rest.length > 0 ? `${path}?${rest}` : path;
};

// Position of a remote state now (it kept playing since it was sent).
const expectedTime = (state, now) => state.paused ? state.time : state.time + Math.max(0, now - state.at);

// What to do locally to follow a remote state: { paused?, time? }.
const followState = ({ paused, time }, remote, now = Date.now()) => {
    const actions = {};
    const target = expectedTime(remote, now);
    if (!Number.isFinite(time) || Math.abs(time - target) > DRIFT_MS) actions.time = Math.round(target);
    if (paused !== remote.paused) actions.paused = remote.paused;
    return actions;
};

// A local change worth telling the room: play/pause, or a jump (seek).
const isLocalChange = (previous, current, elapsed) => {
    if (previous === null) return false;
    if (previous.paused !== current.paused) return true;
    const expected = previous.paused ? previous.time : previous.time + elapsed;
    return Math.abs(current.time - expected) > DRIFT_MS;
};

// Invite: a link to the title's page with the room. Whoever opens it picks a
// source with their own addons and server; the player then joins the room.
// The page comes from this web app when it is served from a real address;
// otherwise from the party service itself (stremio-subgen serves the app at
// /app/), at the network address it reports. `party.webUrl` overrides both.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const inviteBase = (location, configured, serviceUrl) => {
    if (typeof configured === 'string' && /^https?:\/\//.test(configured)) return configured.replace(/#.*$/, '');
    if ((location.protocol === 'http:' || location.protocol === 'https:') && !LOCAL_HOSTS.has(location.hostname)) {
        return `${location.origin}${location.pathname}`;
    }
    return typeof serviceUrl === 'string' ? `${serviceUrl.replace(/\/+$/, '')}/app/` : null;
};

const inviteLink = ({ base, type, id, videoId, room, server }) => {
    const path = ['detail', type, id, videoId].filter((part) => typeof part === 'string' && part.length > 0).map(encodeURIComponent).join('/');
    const params = new URLSearchParams({ party: room });
    if (typeof server === 'string' && server.length > 0) params.set('partyServer', server);
    return `${base}#/${path}?${params.toString()}`;
};

// `partyServer` in a link: the room's service, when it is not this device's.
const serverFromHash = (hash) => {
    const query = typeof hash === 'string' && hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
    const server = new URLSearchParams(query).get('partyServer');
    return typeof server === 'string' && /^(https?):\/\/[^\s/]+(\/[^\s]*)?$/.test(server) ? server.replace(/\/+$/, '') : null;
};

// An invite opened on a title page waits here until a video starts.
const PENDING_KEY = 'party.pending';
const PENDING_MS = 60 * 60 * 1000;

const savePendingParty = (hash, storage, now = Date.now()) => {
    const room = partyFromHash(hash);
    if (room === null || /^#\/player\//.test(hash)) return false;
    storage.setItem(PENDING_KEY, JSON.stringify({ room, server: serverFromHash(hash), at: now }));
    return true;
};

// Reading does not clear it (a render can be thrown away); clearPendingParty
// does, once the player is really on screen.
const clearPendingParty = (storage) => storage.removeItem(PENDING_KEY);

const takePendingParty = (storage, now = Date.now()) => {
    let pending = null;
    try {
        pending = JSON.parse(storage.getItem(PENDING_KEY) || 'null');
    } catch {
        pending = null;
    }
    if (pending === null || !validRoom(pending.room) || !(now - pending.at < PENDING_MS)) return null;
    return { room: pending.room.toUpperCase(), server: typeof pending.server === 'string' ? pending.server : null };
};

module.exports = { inviteBase, inviteLink, serverFromHash, savePendingParty, takePendingParty, clearPendingParty, DRIFT_MS, roomCode, validRoom, partyFromHash, hashWithParty, expectedTime, followState, isLocalChange };
