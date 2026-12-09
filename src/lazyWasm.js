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

const installLazyWasm = (scope) => {
    const wasm = scope.WebAssembly;
    const chrome = chromeVersion(scope.navigator && scope.navigator.userAgent);
    if (chrome === null || chrome >= 69 || !wasm || typeof wasm.Module !== 'function') return false;
    const instantiate = wasm.instantiate.bind(wasm);
    const isBytes = (source) => source instanceof ArrayBuffer || ArrayBuffer.isView(source);
    const fromBytes = (bytes, imports) => new Promise((resolve) => {
        const module = new wasm.Module(bytes);
        resolve(instantiate(module, imports).then((instance) => ({ module, instance })));
    });
    wasm.instantiate = (source, imports) => (isBytes(source) ? fromBytes(source, imports) : instantiate(source, imports));
    wasm.instantiateStreaming = (source, imports) => Promise.resolve(source)
        .then((response) => response.arrayBuffer())
        .then((bytes) => fromBytes(bytes, imports));
    return true;
};

module.exports = { installLazyWasm, chromeVersion };
