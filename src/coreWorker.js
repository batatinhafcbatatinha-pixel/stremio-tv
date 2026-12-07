// The core's Web Worker. The TV apps run from file://, where fetch cannot
// read the core's .wasm: fileFetch reads local files by XHR.
require('./polyfills');
require('./fileFetch').installFileFetch(self);
require('@stremio/stremio-core-web/worker.js');
