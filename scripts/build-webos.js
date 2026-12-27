/* eslint-disable no-console */
// LG TV package:  node scripts/build-webos.js [--skip-build] [--webos4]
// --webos4: for the 2018-2019 LGs (webOS 4, Chrome 53), in dist-webos4.
// Builds, copies into dist-webos/app with appinfo.json, and makes the .ipk
// with the webOS CLI (ares-package) when it is installed.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { ROOT, build, copyTo, addScript } = require('./tv-build');
const { buildTvServer } = require('./build-tv-server');

const WEBOS4 = process.argv.includes('--webos4');
const OUT = path.join(ROOT, WEBOS4 ? 'dist-webos4' : 'dist-webos');
const APP = path.join(OUT, 'app');
const SERVICE = path.join(OUT, 'service');

const hasAres = () => {
    try {
        execSync('ares-package --version', { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
};

// One function compiled at a time: all at once hold 75 MB more. And memory
// collected sooner: 173 MB instead of 248 half a minute after the start.
const V8_FLAGS = ' --wasm-num-compilation-tasks=0 --optimize-for-size';

try {
    // webOS 5 (Chrome 68) is the oldest LG the app supports.
    build({ skip: process.argv.includes('--skip-build'), chrome: WEBOS4 ? '53' : '68' });
    copyTo(APP);
    if (WEBOS4) {
        // Its compiler crashes on the core's biggest functions, and its
        // memory cannot grow safely: 20 MB (320 pages) are set aside at once.
        const core = path.join(APP, 'binaries', 'stremio_core_web_bg.wasm');
        execSync(`node "${path.join(__dirname, 'split-wasm.js')}" "${core}" "${core}" 330 320`, { stdio: 'inherit' });
        // Compiled at the start: only what the home calls (24 s and 60 MB the whole).
        try {
            execSync(`node "${path.join(__dirname, 'part-wasm.js')}" "${core}" "${path.join(ROOT, 'webos', 'core-profile.json')}"`, { stdio: 'inherit' });
        } catch (error) {
            console.log(`The core goes whole, slower to start: ${error.message}`);
        }
        // The seek strip, X-Ray, subtitle timing and intros made by the TV need
        // WebCodecs (Chrome 94), which it does not have: 49 MB it never opens.
        ['binaries/sface.pack', 'binaries/yunet.onnx', 'binaries/ort-wasm-simd-threaded.wasm', 'binaries/ort-wasm-simd-threaded.bin', 'binaries/silero-v6.f16', 'scripts/faces.js', 'scripts/frames.js', 'scripts/voice.js', 'scripts/intro.js', 'scripts/libheif.js']
            .forEach((file) => fs.rmSync(path.join(APP, file), { force: true }));
        fs.readdirSync(path.join(APP, 'scripts'))
            .filter((file) => /^\d+\.chunk\.js$/.test(file) && fs.readFileSync(path.join(APP, 'scripts', file), 'utf8').slice(0, 400).includes('workerSource:'))
            .forEach((file) => fs.rmSync(path.join(APP, 'scripts', file)));
    }
    addScript(APP, '<script src="webOS.js"></script>');
    fs.copyFileSync(path.join(ROOT, 'webos', 'webOS.js'), path.join(APP, 'webOS.js'));
    fs.copyFileSync(path.join(ROOT, 'webos', 'appinfo.json'), path.join(APP, 'appinfo.json'));
    if (WEBOS4) {
        const info = JSON.parse(fs.readFileSync(path.join(APP, 'appinfo.json'), 'utf8'));
        info.v8ExtraFlags += V8_FLAGS;
        fs.writeFileSync(path.join(APP, 'appinfo.json'), JSON.stringify(info, null, 4));
    }
    fs.copyFileSync(path.join(ROOT, 'assets', 'icon.png'), path.join(APP, 'icon.png'));
    fs.copyFileSync(path.join(ROOT, 'assets', 'icon.png'), path.join(APP, 'largeIcon.png'));
    // The TV's own streaming server: a webOS service that runs the Rust binary.
    // Without the ARM toolchain the app still packs, with the PC's server only.
    let service = null;
    try {
        const binary = buildTvServer();
        fs.cpSync(path.join(ROOT, 'webos', 'service'), SERVICE, { recursive: true });
        fs.copyFileSync(binary, path.join(SERVICE, 'stremio-tv-server'));
        service = SERVICE;
    } catch (error) {
        console.log(`TV streaming server left out (${error.message}); the app will need the PC's server.`);
    }
    if (!hasAres()) {
        console.log('webOS CLI not found: npm install -g @webos-tools/cli, then run again to get the .ipk.');
    } else {
        execSync(`ares-package --no-minify -o "${OUT}" "${APP}"${service ? ` "${service}"` : ''}`, { cwd: ROOT, stdio: 'inherit' });
    }
} catch (error) {
    console.error(error.message);
    process.exit(1);
}
