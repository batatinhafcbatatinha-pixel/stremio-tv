const { createDeviceSync } = require('../src/common/deviceSync');

class MemoryStorage {
    constructor() {
        this.map = new Map();
    }
    getItem(key) {
        return this.map.has(key) ? this.map.get(key) : null;
    }
    setItem(key, value) {
        this.map.set(key, String(value));
    }
    removeItem(key) {
        this.map.delete(key);
    }
}

// The engine writes with Storage.prototype methods: point them at the fake.
beforeAll(() => {
    globalThis.Storage = MemoryStorage;
});
afterAll(() => {
    delete globalThis.Storage;
});

// A tiny service with the same merge rule as stremio-subgen /sync.
const service = () => {
    const entries = {};
    return {
        entries,
        request: async (method, body) => {
            if (method === 'POST') {
                Object.entries(body.changes).forEach(([key, entry]) => {
                    if (!entries[key] || entry.updatedAt > entries[key].updatedAt) entries[key] = entry;
                });
            }
            return { entries: JSON.parse(JSON.stringify(entries)) };
        },
    };
};

describe('device sync', () => {
    it('carries a change from one device to another, entry by entry', async () => {
        const server = service();
        let clock = 1000;
        const now = () => clock;
        const tv = new MemoryStorage();
        const pc = new MemoryStorage();
        tv.setItem('lists.custom', '{"a":1}');
        const tvSync = createDeviceSync({ storage: tv, request: server.request, now });
        const pcSync = createDeviceSync({ storage: pc, request: server.request, now });

        await tvSync.sync();
        expect(server.entries['lists.custom'].value).toBe('{"a":1}');
        const applied = await pcSync.sync();
        expect(applied).toEqual(['lists.custom']);
        expect(pc.getItem('lists.custom')).toBe('{"a":1}');

        clock = 2000;
        pc.setItem('skip.marks', '{"x":2}');
        pcSync.markChanged('skip.marks');
        clock = 3000;
        tv.setItem('lists.custom', '{"a":2}');
        tvSync.markChanged('lists.custom');
        await pcSync.sync();
        await tvSync.sync();
        await pcSync.sync();
        expect(tv.getItem('skip.marks')).toBe('{"x":2}');
        expect(pc.getItem('lists.custom')).toBe('{"a":2}');
        expect(pcSync.status().state).toBe('ok');
    });

    it('keeps what a device had when it first meets the account copy', async () => {
        const server = service();
        server.entries['lists.custom'] = { value: '{"remote":1}', updatedAt: 500 };
        const phone = new MemoryStorage();
        phone.setItem('lists.custom', '{"local":1}');
        await createDeviceSync({ storage: phone, request: server.request, now: () => 1000 }).sync();
        expect(phone.getItem('lists.custom')).toBe('{"remote":1}');
        expect(phone.getItem('deviceSync.backup.lists.custom')).toBe('{"local":1}');
    });

    it('removals travel and unknown keys are ignored', async () => {
        const server = service();
        server.entries['discover.filters'] = { value: null, updatedAt: 900 };
        server.entries['player.hdrMode'] = { value: 'tone', updatedAt: 900 };
        const device = new MemoryStorage();
        device.setItem('player.hdrMode', 'native');
        const engine = createDeviceSync({ storage: device, request: server.request, now: () => 1000 });
        await engine.sync();
        expect(device.getItem('player.hdrMode')).toBe('native'); // per device
        expect(device.getItem('discover.filters')).toBe(null);
    });

    it('reports a service that cannot be reached', async () => {
        const engine = createDeviceSync({ storage: new MemoryStorage(), request: async () => { throw new Error('offline'); } });
        await engine.sync();
        expect(engine.status()).toMatchObject({ state: 'error', error: 'offline' });
    });

});
