/* eslint-disable no-console */
// LG TV package:  node scripts/build-webos.js [--skip-build]
// Builds, copies into dist-webos/app with appinfo.json, and makes the .ipk
// with the webOS CLI (ares-package) when it is installed.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { ROOT, build, copyTo, addScript } = require('./tv-build');
const { buildTvServer } = require('./build-tv-server');

const OUT = path.join(ROOT, 'dist-webos');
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

try {
    // webOS 5 (Chrome 68) is the oldest LG the app supports.
    build({ skip: process.argv.includes('--skip-build'), chrome: '68' });
    copyTo(APP);
    addScript(APP, '<script src="webOS.js"></script>');
    fs.copyFileSync(path.join(ROOT, 'webos', 'webOS.js'), path.join(APP, 'webOS.js'));
    fs.copyFileSync(path.join(ROOT, 'webos', 'appinfo.json'), path.join(APP, 'appinfo.json'));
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
