const { parseManifest } = require('../src/common/extensions/manifest');
const { ExtensionHost } = require('../src/common/extensions/host');
const { extensionDocument } = require('../src/common/extensions/sdk');

const manifest = (permissions) => parseManifest({ id: 'test.ext', name: 'Test', version: '1.0.0', main: 'main.js', permissions }, 'https://example.com/ext/extension.json');
const installed = (permissions) => ({ url: 'https://example.com/ext/extension.json', manifest: manifest(permissions), code: '', granted: permissions, enabled: true, installedAt: 0 });

describe('extension manifest', () => {
    it('resolves main next to the manifest and keeps known permissions', () => {
        const m = manifest(['player.read', 'player.read', 'ui.notify']);
        expect(m.main).toBe('https://example.com/ext/main.js');
        expect(m.permissions).toEqual(['player.read', 'ui.notify']);
    });

    it('refuses unknown permissions, bad ids and non-http scripts', () => {
        expect(() => manifest(['account.read'])).toThrow('unknown permission');
        expect(() => parseManifest({ id: '../x', name: 'a', version: '1', main: 'a.js' }, 'https://e.com/')).toThrow('id');
        expect(() => parseManifest({ id: 'abc', name: 'a', version: '1', main: 'javascript:alert(1)' }, 'https://e.com/')).toThrow('http');
    });
});

describe('extension host', () => {
    const setup = (permissions) => {
        const host = new ExtensionHost();
        const item = host.load(installed(permissions), false);
        const calls = [];
        host.provide('player', {
            getState: () => ({ time: 12, duration: 100, paused: false }),
            play: () => calls.push('play'),
            pause: () => calls.push('pause'),
            seek: (s) => calls.push(['seek', s]),
        });
        host.provide('ui', { toast: (title) => calls.push(['toast', title]) });
        return { host, item, calls };
    };

    it('only answers what was granted', () => {
        const { host, item, calls } = setup(['player.read']);
        expect(host.call(item, 'player.getState', [])).toEqual({ time: 12, duration: 100, paused: false });
        expect(() => host.call(item, 'player.seek', [5])).toThrow('permission "player.control" not granted');
        expect(() => host.call(item, 'subscribe', ['meta.change'])).toThrow('metadata.read');
        expect(() => host.call(item, 'core.dispatch', [])).toThrow('unknown method');
        expect(calls).toEqual([]);
    });

    it('checks arguments and limits notices', () => {
        const { host, item, calls } = setup(['player.control', 'ui.notify', 'ui.buttons']);
        expect(() => host.call(item, 'player.seek', [-1])).toThrow('>= 0');
        host.call(item, 'player.seek', [30]);
        host.call(item, 'ui.toast', ['Hi']);
        expect(() => host.call(item, 'ui.toast', ['again'])).toThrow('too many');
        expect(calls).toEqual([['seek', 30], ['toast', 'Hi']]);
        ['b1', 'b2', 'b3'].forEach((id) => host.call(item, 'ui.addButton', [{ id, label: 'Skip' }]));
        expect(() => host.call(item, 'ui.addButton', [{ id: 'b4', label: 'More' }])).toThrow('at most');
        expect(host.listButtons().map((b) => b.key)).toEqual(['test.ext/b1', 'test.ext/b2', 'test.ext/b3']);
    });

    it('sends events only to subscribed extensions with the permission', () => {
        const { host, item } = setup(['player.read']);
        const posted = [];
        item.frame = { contentWindow: { postMessage: (m) => posted.push(m) } };
        host.emit('player.time', { time: 1 });
        host.call(item, 'subscribe', ['player.time']);
        host.emit('player.time', { time: 2 });
        host.emit('meta.change', { id: 'tt1' });
        expect(posted).toEqual([{ stremioExtension: 1, type: 'event', name: 'player.time', data: { time: 2 } }]);
    });
});

describe('extension document', () => {
    it('blocks network without the permission and cannot be broken out of', () => {
        const page = extensionDocument({ ...installed([]), code: 'var s = "</script><img src=x>";' });
        expect(page).toContain("connect-src 'none'");
        expect(page).not.toContain('</script><img');
        expect(extensionDocument({ ...installed(['network']), code: '' })).toContain('connect-src *');
    });
});
