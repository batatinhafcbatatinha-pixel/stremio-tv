// Build of the TV app (Samsung Tizen, LG webOS). The TV packages run from
// file://, so every path is relative and there is no service worker.

const path = require('path');
const webpack = require('webpack');
const HtmlWebPackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const packageJson = require('./package.json');

// The 2018-2019 LGs (build-webos.js --webos4): no seek strip and no X-Ray.
const OLD_TV = process.env.TV_CHROME === '53';
const LEFT_OUT = [
    [/^\.\/(useSeekFrames|useSpriteFrames)$/, 'noScenes.js'],
    [/^\.\/(SeekStrip|xray\/XrayPanel)$/, 'noPanel.js'],
    [/^\.\/xray\/useXray$/, 'noXray.js'],
];

module.exports = (env, argv) => ({
    mode: argv.mode,
    devtool: argv.mode === 'production' ? false : 'eval-source-map',
    entry: {
        main: './src/index.js',
        worker: './src/coreWorker.js',
        ...(OLD_TV ? {} : {
            voice: './src/voice/voiceWorker.js',
            intro: './src/intro/introWorker.js',
            frames: './src/frames/framesWorker.js',
            faces: './src/faces/facesWorker.js',
        }),
    },
    output: {
        path: path.join(__dirname, 'build'),
        filename: 'scripts/[name].js',
        chunkFilename: 'scripts/[name].chunk.js',
        clean: true,
    },
    module: {
        rules: [
            {
                // Loaded by onnxruntime itself, once per thread.
                test: /ort-wasm-simd-threaded\.mjs$/,
                type: 'asset/resource',
                generator: { filename: 'binaries/[name].bin' },
            },
            {
                test: /libheif-bundle\.js$/,
                type: 'asset/resource',
                generator: { filename: 'scripts/libheif.js' },
            },
            {
                test: /\.js$/,
                // core-legacy: an already transpiled copy of stremio-core-web.
                exclude: /node_modules|core-legacy/,
                use: 'babel-loader',
            },
            {
                test: /\.(ts|tsx)$/,
                exclude: /node_modules/,
                use: [
                    'babel-loader',
                    { loader: 'ts-loader', options: { transpileOnly: true, compilerOptions: { target: 'ES2019', jsx: 'preserve' } } },
                ],
            },
            {
                test: /\.less$/,
                use: [
                    MiniCssExtractPlugin.loader,
                    {
                        loader: 'css-loader',
                        options: {
                            esModule: false,
                            modules: { auto: (file) => !file.endsWith('global.less'), namedExport: false, localIdentName: '[local]-[hash:base64:5]' },
                        },
                    },
                    'less-loader',
                ],
            },
            {
                test: /\.css$/,
                use: [MiniCssExtractPlugin.loader, 'css-loader'],
            },
            {
                test: /\.(ttf|woff2?)$/,
                type: 'asset/resource',
                generator: { filename: 'fonts/[name][ext]' },
            },
            {
                test: /\.(png|jpe?g|svg)$/,
                type: 'asset/resource',
                generator: { filename: 'images/[name][ext]' },
            },
            {
                test: /\.(wasm|f16|onnx|pack)$/,
                type: 'asset/resource',
                generator: { filename: 'binaries/[name][ext]' },
            },
        ],
    },
    resolve: {
        extensions: ['.tsx', '.ts', '.js', '.json', '.less', '.wasm'],
        alias: {
            'stremio-tv': path.resolve(__dirname, 'src'),
            // Older TV browsers: the core without WebAssembly reference types
            // (scripts/build-core-legacy.js), chosen by the TV build scripts.
            ...(process.env.CORE_WEB_DIR ? { '@stremio/stremio-core-web': path.resolve(process.env.CORE_WEB_DIR) } : {}),
        },
    },
    devServer: {
        host: '0.0.0.0',
        port: 8090,
        static: false,
        hot: false,
        liveReload: false,
    },
    optimization: {
        minimize: argv.mode === 'production',
        minimizer: [new TerserPlugin({ exclude: /libheif/, extractComments: false, terserOptions: { ecma: 5, output: { comments: false } } })],
    },
    plugins: [
        new webpack.EnvironmentPlugin({
            DEBUG: argv.mode !== 'production',
            VERSION: packageJson.version,
            // The PC address the Control Center fills in when it installs the app.
            PC_SERVER_URL: '',
            NO_SCENES: OLD_TV,
        }),
        ...(OLD_TV ? LEFT_OUT.map(([name, file]) => new webpack.NormalModuleReplacementPlugin(name, path.join(__dirname, 'src', 'player', file))) : []),
        new webpack.ProvidePlugin({ Buffer: ['buffer', 'Buffer'] }),
        new MiniCssExtractPlugin({ filename: 'styles/[name].css', chunkFilename: 'styles/[name].chunk.css' }),
        new HtmlWebPackPlugin({ template: './src/index.html', inject: false, scriptLoading: 'blocking' }),
    ],
});
