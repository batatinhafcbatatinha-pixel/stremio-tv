// Only the media workers (src/voice, ...), in seconds: to try them on a TV
// without the whole build.   node scripts/build-workers.js <folder> [name]
const path = require('path');
const webpack = require('webpack');

const [folder, only] = process.argv.slice(2);
const config = require('../webpack.config.js')({}, { mode: 'production' });
const names = only ? [only] : Object.keys(config.entry).filter((name) => name !== 'main' && name !== 'worker');
webpack({
    ...config,
    mode: 'production',
    entry: Object.fromEntries(names.map((name) => [name, config.entry[name]])),
    output: { ...config.output, path: path.resolve(folder), clean: false },
    plugins: [],
    // Quicker, and readable on the TV.
    optimization: { minimize: false },
}, (error, stats) => {
    if (error) throw error;
    console.log(stats.toString({ all: false, assets: true, errors: true, warnings: true, timings: true }));
    process.exitCode = stats.hasErrors() ? 1 : 0;
});
