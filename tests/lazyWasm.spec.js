const { installLazyWasm, chromeVersion } = require('../src/lazyWasm');

const scope = (userAgent) => {
    const compiled = [];
    function Module(bytes) {
        compiled.push(bytes);
        this.bytes = bytes;
    }
    const WebAssembly = {
        Module,
        instantiate: jest.fn((source) => Promise.resolve(source instanceof Module ? { exports: {} } : { module: 'streamed', instance: {} })),
        instantiateStreaming: jest.fn(),
    };
    return { navigator: { userAgent }, WebAssembly, compiled };
};

describe('lazyWasm', () => {
    it('reads the Chrome version', () => {
        expect(chromeVersion('Mozilla/5.0 (Web0S; Linux/SmartTV) Chrome/68.0.3440.106 Safari/537.36')).toBe(68);
        expect(chromeVersion('Mozilla/5.0 Firefox/120')).toBe(null);
    });

    it('leaves newer browsers alone', () => {
        const s = scope('Chrome/94.0.4606.128');
        const original = s.WebAssembly.instantiate;
        expect(installLazyWasm(s)).toBe(false);
        expect(s.WebAssembly.instantiate).toBe(original);
    });

    it('compiles streamed bytes synchronously on Chrome 68', async () => {
        const s = scope('Chrome/68.0.3440.106');
        expect(installLazyWasm(s)).toBe(true);
        const bytes = new ArrayBuffer(8);
        const result = await s.WebAssembly.instantiateStreaming(Promise.resolve({ arrayBuffer: () => Promise.resolve(bytes) }), {});
        expect(s.compiled).toEqual([bytes]);
        expect(result.module.bytes).toBe(bytes);
        expect(result.instance).toEqual({ exports: {} });
    });

    it('keeps no compiled module on webOS 4, so it is freed', async () => {
        const s = scope('Chrome/53.0.2785.34');
        installLazyWasm(s);
        await expect(s.WebAssembly.instantiate(new ArrayBuffer(8), {})).resolves.toEqual({ module: null, instance: { exports: {} } });
    });

    it('gives the core its parts on webOS 4, those of the first screens after a while', async () => {
        jest.useFakeTimers();
        const s = scope('Chrome/53.0.2785.34');
        const read = [];
        s.setTimeout = setTimeout;
        s.XMLHttpRequest = function () {
            this.open = (method, url, async) => { this.url = url; this.async = async; read.push(url); };
            this.send = () => {
                this.response = this.async ? { parts: 3, soon: 2 } : new ArrayBuffer(4);
                if (this.async) this.onload();
            };
        };
        s.WebAssembly.Instance = jest.fn();
        const ensure = jest.fn();
        s.WebAssembly.instantiate = jest.fn(() => Promise.resolve({ exports: { ensure, memory: 'm', table: 't' } }));
        installLazyWasm(s);
        const imports = {};
        await s.WebAssembly.instantiate(new ArrayBuffer(8), imports);
        expect(ensure).not.toHaveBeenCalled();
        jest.advanceTimersByTime(10000);
        expect(ensure.mock.calls).toEqual([[0, 0], [0, 1]]);
        imports.parts.load(2);
        expect(read).toEqual(['../binaries/core-parts.json', '../binaries/core-2.wasm']);
        expect(s.WebAssembly.Instance.mock.calls[0][1]).toEqual({ core: { memory: 'm', table: 't' } });
        jest.useRealTimers();
    });

    it('passes a compiled module through', async () => {
        const s = scope('Chrome/68.0.3440.106');
        installLazyWasm(s);
        const module = new s.WebAssembly.Module(new ArrayBuffer(1));
        await expect(s.WebAssembly.instantiate(module, {})).resolves.toEqual({ exports: {} });
    });
});
