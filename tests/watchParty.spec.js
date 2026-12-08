const { roomCode, partyFromHash, hashWithParty, followState, isLocalChange, inviteBase, inviteLink, serverFromHash, savePendingParty, takePendingParty, clearPendingParty } = require('../src/player/party/watchParty');

describe('watch party', () => {
    it('makes and reads room codes', () => {
        expect(roomCode(() => 0)).toBe('AAAAAA');
        expect(roomCode()).toMatch(/^[A-Z2-9]{6}$/);
        expect(partyFromHash('#/player/abc?party=x7kq2m')).toBe('X7KQ2M');
        expect(partyFromHash('#/player/abc?party=a!')).toBeNull();
        expect(partyFromHash('#/player/abc')).toBeNull();
        expect(hashWithParty('#/player/abc', 'ROOM42')).toBe('#/player/abc?party=ROOM42');
        expect(hashWithParty('#/player/abc?party=ROOM42&x=1', null)).toBe('#/player/abc?x=1');
    });

    it('follows a remote state', () => {
        const remote = { paused: false, time: 60000, at: 1000 };
        expect(followState({ paused: true, time: 60000 }, remote, 2000)).toEqual({ paused: false });
        expect(followState({ paused: false, time: 61500 }, remote, 2000)).toEqual({});
        expect(followState({ paused: false, time: 10000 }, remote, 2000)).toEqual({ time: 61000 });
        expect(followState({ paused: false, time: 70000 }, { paused: true, time: 30000, at: 0 }, 5000)).toEqual({ time: 30000, paused: true });
    });

    it('detects local play, pause and seeks', () => {
        const previous = { paused: false, time: 10000 };
        expect(isLocalChange(previous, { paused: false, time: 11000 }, 1000)).toBe(false);
        expect(isLocalChange(previous, { paused: true, time: 11000 }, 1000)).toBe(true);
        expect(isLocalChange(previous, { paused: false, time: 40000 }, 1000)).toBe(true);
        expect(isLocalChange(null, { paused: false, time: 0 }, 0)).toBe(false);
    });
});



describe('watch party invites', () => {
    const memory = () => {
        const store = new Map();
        return { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) };
    };

    it('builds a link to the title page with the room and its service', () => {
        const link = inviteLink({ base: 'http://192.168.0.10:7861/app/', type: 'series', id: 'tt0903747', videoId: 'tt0903747:1:2', room: 'ABC234', server: 'http://192.168.0.10:7861' });
        expect(link).toBe('http://192.168.0.10:7861/app/#/detail/series/tt0903747/tt0903747%3A1%3A2?party=ABC234&partyServer=http%3A%2F%2F192.168.0.10%3A7861');
        expect(partyFromHash(link.slice(link.indexOf('#')))).toBe('ABC234');
        expect(serverFromHash(link.slice(link.indexOf('#')))).toBe('http://192.168.0.10:7861');
        expect(serverFromHash('#/x?partyServer=javascript:alert(1)')).toBeNull();
    });

    it('opens the link from the app when it is served from a real address, else from the party service', () => {
        expect(inviteBase({ protocol: 'http:', hostname: '192.168.0.5', origin: 'http://192.168.0.5:8080', pathname: '/' }, null, 'http://192.168.0.10:7861')).toBe('http://192.168.0.5:8080/');
        expect(inviteBase({ protocol: 'http:', hostname: '127.0.0.1', origin: 'http://127.0.0.1:11470', pathname: '/' }, null, 'http://192.168.0.10:7861')).toBe('http://192.168.0.10:7861/app/');
        expect(inviteBase({ protocol: 'file:', hostname: '', origin: 'null', pathname: '/index.html' }, null, 'http://192.168.0.10:7861/')).toBe('http://192.168.0.10:7861/app/');
        expect(inviteBase({ protocol: 'file:' }, 'https://my.example/app/#/x', null)).toBe('https://my.example/app/');
    });

    it('keeps an invite opened on a title page for the next video', () => {
        const storage = memory();
        expect(savePendingParty('#/player/abc?party=ABC234', storage)).toBe(false);
        expect(savePendingParty('#/detail/movie/tt1?party=abc234&partyServer=http%3A%2F%2F10.0.0.2%3A7861', storage, 1000)).toBe(true);
        expect(takePendingParty(storage, 2000)).toEqual({ room: 'ABC234', server: 'http://10.0.0.2:7861' });
        clearPendingParty(storage);
        expect(takePendingParty(storage, 2000)).toBeNull();
        savePendingParty('#/detail/movie/tt1?party=ABC234', storage, 0);
        expect(takePendingParty(storage, 2 * 60 * 60 * 1000)).toBeNull();
    });
});
