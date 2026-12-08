module.exports = {
    presets: [
        // Polyfills (core-js) for what older TV browsers lack, like
        // Array.prototype.flatMap on LG webOS 5 (Chrome 68): see src/polyfills.js.
        ['@babel/preset-env', {
            // The oldest browser of the TV being built: only what it lacks
            // gets polyfilled (TV_CHROME: 68 for LG webOS 5; 47, the default,
            // for old Samsungs).
            targets: { chrome: process.env.TV_CHROME || '47' },
            useBuiltIns: 'entry',
            corejs: '3.51',
            // The core's glue checks ArrayBuffer.prototype.detached to know when
            // the wasm memory grew; core-js cannot tell a detached buffer on old
            // engines and answers false, which leaves the core reading a dead buffer.
            exclude: ['es.array-buffer.detached', 'es.array-buffer.transfer', 'es.array-buffer.transfer-to-fixed-length'],
        }],
        '@babel/preset-react',
    ],
};
