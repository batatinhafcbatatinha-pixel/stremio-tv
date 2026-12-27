// The core's WebAssembly compiled lazily on old Chrome (LG webOS 5, Chrome 68).
//
// Chrome 68 has no baseline wasm compiler (Liftoff came in 69): it compiles
// the 5 MB core with TurboFan before the first screen, ~20 s on the LG. The
// webOS package turns on V8's lazy compilation (v8ExtraFlags in
// appinfo.json), which compiles each function when first called, but V8 6.8
// only honours it in synchronous compilation: the core's loader streams it.
// Here the bytes go through `new WebAssembly.Module` instead; this is the
// core's own worker, so blocking it costs nothing.

const chromeVersion = (userAgent) => {
    const match = /Chrome\/(\d+)/.exec(userAgent || '');
    return match ? Number(match[1]) : null;
};

// The core in parts (scripts/part-wasm.js): load(k) is called by the core when
// it needs a function of part k, and waits for it. Those the first screens use
// come one at a time once the home is up, so that a click finds them there.
const SOON_MS = 4000;
const NEXT_MS = 300;

const loadParts = (scope, imports) => {
    const parts = { instance: null };
    const read = (file, type, done) => {
        const request = new scope.XMLHttpRequest();
        request.open('GET', `../binaries/${file}`, done !== undefined);
        request.responseType = type;
        if (done) request.onload = () => done(request.response);
        request.send();
        return request.response;
    };
    imports.parts = {
        load: (k) => {
            const { memory, table } = parts.instance.exports;
            new scope.WebAssembly.Instance(new scope.WebAssembly.Module(read(`core-${k}.wasm`, 'arraybuffer')), { core: { memory, table } });
        },
    };
    parts.start = (instance) => {
        parts.instance = instance;
        if (!instance.exports.ensure) return;
        read('core-parts.json', 'json', ({ soon }) => {
            const next = (k) => {
                if (k === soon) return;
                instance.exports.ensure(0, k);
                scope.setTimeout(() => next(k + 1), NEXT_MS);
            };
            scope.setTimeout(() => next(0), SOON_MS);
        });
    };
    return parts;
};

const installLazyWasm = (scope) => {
    const wasm = scope.WebAssembly;
    const chrome = chromeVersion(scope.navigator && scope.navigator.userAgent);
    if (chrome === null || chrome >= 69 || !wasm || typeof wasm.Module !== 'function') return false;
    const instantiate = wasm.instantiate.bind(wasm);
    // On webOS 4 the compiled module holds 60 MB and the TV closes the app when
    // memory runs out: nothing keeps it, so V8 frees it once the core runs.
    const small = chrome < 68;
    const isBytes = (source) => source instanceof ArrayBuffer || ArrayBuffer.isView(source);
    const fromBytes = (bytes, imports) => new Promise((resolve) => {
        let module = new wasm.Module(bytes);
        if (!small) {
            resolve(instantiate(module, imports).then((instance) => ({ module, instance })));
            return;
        }
        const parts = loadParts(scope, imports);
        const started = instantiate(module, imports).then((instance) => {
            parts.start(instance);
            return { module: null, instance };
        });
        module = null;
        resolve(started);
    });
    wasm.instantiate = (source, imports) => (isBytes(source) ? fromBytes(source, imports) : instantiate(source, imports));
    wasm.instantiateStreaming = (source, imports) => Promise.resolve(source)
        .then((response) => response.arrayBuffer())
        .then((bytes) => fromBytes(bytes, imports));
    return true;
};

module.exports = { installLazyWasm, chromeVersion };
