// Shared steps of the TV packages: the production build with the TV core,
// copied into dist-<tv>/app.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');

// chrome: the oldest Chrome of that TV, for the polyfills (babel.config.js).
const build = ({ skip, chrome }) => {
    // TV browsers up to 2022 are older than Chrome 96: the core rebuilt
    // without WebAssembly reference types (scripts/build-core-legacy.js).
    const legacyCore = path.join(ROOT, 'core-legacy');
    if (!fs.existsSync(path.join(legacyCore, 'stremio_core_web_bg.wasm'))) {
        throw new Error('core-legacy/ not found: run node scripts/build-core-legacy.js <stremio-core checkout> first');
    }
    if (!skip) {
        execSync('node node_modules/webpack/bin/webpack.js --mode production', { cwd: ROOT, stdio: 'inherit', env: { ...process.env, CORE_WEB_DIR: legacyCore, TV_CHROME: chrome } });
    }
    if (!fs.existsSync(path.join(BUILD, 'index.html'))) throw new Error('build/index.html not found: run without --skip-build');
};

const copyTo = (app) => {
    fs.rmSync(path.dirname(app), { recursive: true, force: true });
    fs.cpSync(BUILD, app, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'THIRD_PARTY.md'), path.join(app, 'THIRD_PARTY.md'));
    for (const file of fs.readdirSync(app, { recursive: true })) {
        if (String(file).endsWith('.map')) fs.rmSync(path.join(app, String(file)));
    }
};

const addScript = (app, tag) => {
    const index = path.join(app, 'index.html');
    const html = fs.readFileSync(index, 'utf8');
    if (!html.includes(tag)) fs.writeFileSync(index, html.replace(/<head>/i, `<head>\n    ${tag}`));
};

module.exports = { ROOT, build, copyTo, addScript };
