// A Tizen service is loaded as a CommonJS module, independently of the UI.
const path = require('path');
const webpack = require('webpack');

module.exports = (app) => new Promise((resolve, reject) => {
    webpack({
        mode: 'production',
        target: 'node4',
        entry: path.resolve(__dirname, '../tizen/service.js'),
        output: { path: app, filename: 'service.js', library: { type: 'commonjs2' } },
        // ws uses JS fallbacks when these optional native modules are absent.
        plugins: [new webpack.IgnorePlugin({ resourceRegExp: /^(bufferutil|utf-8-validate)$/ })],
        module: { rules: [{
            test: /\.js$/,
            use: { loader: 'babel-loader', options: {
                configFile: false, sourceType: 'unambiguous',
                presets: [['@babel/preset-env', { targets: { node: '4.4' } }]],
            } },
        }] },
    }, (error, stats) => {
        if (error) return reject(error);
        if (stats.hasErrors()) return reject(new Error(stats.toString({ all: false, errors: true })));
        if (stats.hasWarnings()) console.warn(stats.toString({ all: false, warnings: true }));
        resolve();
    });
});
