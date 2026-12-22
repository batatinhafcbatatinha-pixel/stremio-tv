/* eslint-disable no-console */
// Samsung TV package:  node scripts/build-tizen.js [--skip-build] [--profile <certificate profile>]
// Builds, copies into dist-tizen/app with config.xml, and signs a .wgt with
// the Tizen CLI when it is installed.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { ROOT, build, copyTo, addScript } = require('./tv-build');

const OUT = path.join(ROOT, 'dist-tizen');
const APP = path.join(OUT, 'app');
const args = process.argv.slice(2);
const profileIndex = args.indexOf('--profile');
const profile = profileIndex !== -1 ? args[profileIndex + 1] : process.env.TIZEN_PROFILE;

const run = (command, cwd = ROOT) => execSync(command, { cwd, stdio: 'inherit' });

const findTz = () => {
    const exe = process.platform === 'win32' ? 'tz.exe' : 'tz';
    const candidates = [
        process.env.TIZEN_STUDIO && path.join(process.env.TIZEN_STUDIO, 'tools', 'tizen-core', exe),
        process.platform === 'win32' ? 'C:\\tizen-studio\\tools\\tizen-core\\tz.exe' : path.join(require('os').homedir(), 'tizen-studio', 'tools', 'tizen-core', 'tz'),
    ].filter(Boolean);
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    return found ? `"${found}"` : null;
};

const zipApp = (target) => {
    fs.rmSync(target, { force: true });
    const entries = fs.readdirSync(APP).map((entry) => `"${entry}"`).join(' ');
    if (process.platform === 'linux') {
        run(`zip -qr "${target}" ${entries}`, APP);
        return;
    }
    const tar = process.platform === 'win32' ? `"${path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')}"` : 'tar';
    run(`${tar} -a -c -f "${target}.zip" ${entries}`, APP);
    fs.renameSync(`${target}.zip`, target);
};

const main = async () => {
    build({ skip: args.includes('--skip-build'), chrome: '47' });
    copyTo(APP);
    await require('./build-tizen-service')(APP);
    // The Samsung APIs (AVPlay player, keys) only exist on the TV. Async: as
    // a deferred script it ran before the app and moved DOMContentLoaded
    // 150-300 ms later (round 3). Nothing reads webapis before the core is up
    // (voice, capabilities, the player come seconds later); it is a local
    // file, in place long before.
    addScript(APP, '<script async src="$WEBAPIS/webapis/webapis.js"></script>');
    // Personal additions to one's own TV; the folder is not in the repository.
    const local = path.join(ROOT, 'local', 'after-build.js');
    if (fs.existsSync(local)) require(local)(APP);
    fs.copyFileSync(path.join(ROOT, 'tizen', 'config.xml'), path.join(APP, 'config.xml'));
    fs.copyFileSync(path.join(ROOT, 'assets', 'icon.png'), path.join(APP, 'icon.png'));
    const tz = findTz();
    if (tz === null) {
        console.log('Tizen CLI not found: install Tizen Studio and run again to get the .wgt.');
        return;
    }
    const unsigned = path.join(OUT, 'unsigned.wgt');
    const signed = path.join(OUT, 'StremioTV.wgt');
    zipApp(unsigned);
    run(`${tz} pack -t wgt ${profile ? `-s "${profile}" ` : ''}-b "${unsigned}" -o "${signed}"`);
    fs.rmSync(unsigned, { force: true });
    console.log(`Package: ${path.relative(ROOT, signed)}`);
};

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
