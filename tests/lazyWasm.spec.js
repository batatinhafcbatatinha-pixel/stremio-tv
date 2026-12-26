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

    it('frees the compiled module where the collector is exposed (webOS 4)', async () => {
        jest.useFakeTimers();
        const s = scope('Chrome/53.0.2785.34');
        s.gc = jest.fn();
        installLazyWasm(s);
        const started = s.WebAssembly.instantiate(new ArrayBuffer(8), {});
        // Before the instance exists V8 5.3 would collect the code it needs.
        expect(s.gc).not.toHaveBeenCalled();
        jest.runAllTimers();
        jest.useRealTimers();
        expect(s.gc).toHaveBeenCalledTimes(2);
        expect(await started).toEqual({ module: null, instance: { exports: {} } });
    });

    it('passes a compiled module through', async () => {
        const s = scope('Chrome/68.0.3440.106');
        installLazyWasm(s);
        const module = new s.WebAssembly.Module(new ArrayBuffer(1));
        await expect(s.WebAssembly.instantiate(module, {})).resolves.toEqual({ exports: {} });
    });
});
