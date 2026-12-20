import { readLgCache, saveLgCache } from '../src/common/webosCache';

test('LG stores only supported disk budgets and leaves Tizen RAM alone', () => {
    const request = jest.fn();
    window.webOS = { service: { request } };
    localStorage.setItem('tv.cacheMiB', '48');
    saveLgCache(500);
    expect(readLgCache()).toBe(500);
    expect(request).toHaveBeenCalledWith(expect.stringMatching(/^luna:/), { method: 'cache', parameters: { cacheMB: 500 } });
    saveLgCache(4096);
    expect(request).toHaveBeenCalledTimes(1);
    saveLgCache(0);
    expect(readLgCache()).toBe(0);
    expect(localStorage.getItem('tv.cacheMiB')).toBe('48');
    delete window.webOS;
});

test('webOS starts the native process with the preference and restarts once to restore automatic', () => {
    const handlers = {};
    const children = [];
    const { EventEmitter } = require('events');
    const spawn = jest.fn(() => {
        const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter(), kill: jest.fn() });
        children.push(child);
        return child;
    });
    const service = { register: (key, fn) => { handlers[key] = fn; } };
    const modules = {
        path: require('path'), child_process: { spawn }, 'webos-service': function Service() { return service; },
        fs: { existsSync: () => true, writeFileSync() {}, unlinkSync() {}, statSync: () => ({ size: 1, mtime: new Date(0) }) },
    };
    const code = require('fs').readFileSync(require.resolve('../webos/service/service.js'), 'utf8');
    require('vm').runInNewContext(code, { require: (id) => modules[id], process: { env: { HOME: '/home/lg' }, on() {} }, __dirname: '/app' });
    const message = (cacheMB) => ({ payload: { cacheMB }, respond: jest.fn() });
    handlers.start(message(500));
    expect(spawn.mock.calls[0][2].env.TV_SERVER_CACHE_MB).toBe('500');
    handlers.cache(message(500));
    expect(children[0].kill).not.toHaveBeenCalled();
    handlers.cache(message(0));
    expect(children[0].kill).toHaveBeenCalledTimes(1);
    children[0].emit('exit', 0);
    expect(spawn.mock.calls[1][2].env.TV_SERVER_CACHE_MB).toBeUndefined();
});
