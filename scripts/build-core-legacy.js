// Copyright (C) 2017-2026 Smart code 203358507
/* eslint-disable no-console */

// The core (stremio-core-web) for older TV browsers, like LG webOS 22-23
// (Chrome 94): the published .wasm uses WebAssembly reference types
// (externref), which only Chrome 96+ has, so the app stopped at
// "invalid value type 'externref'". This rebuilds the same core version
// without them:
//   node scripts/build-core-legacy.js <stremio-core checkout>
// The checkout must be at the tag of the installed version
// (stremio-core-web-v<version>) and already built with
//   RUSTFLAGS="-C target-cpu=mvp -C target-feature=+mutable-globals,+nontrapping-fptoint,+bulk-memory,+multivalue,+sign-ext"
//   cargo build --release --target wasm32-unknown-unknown   (in stremio-core-web, Rust of its rust-toolchain.toml)
// and wasm-bindgen-cli of the same version as the published package.
// Even older TVs, like LG webOS 5 (2020, Chrome 68), only know WebAssembly
// 1.0: Rust's prebuilt std still uses sign-ext, bulk memory and non-trapping
// float-to-int, so the module is then lowered with binaryen's wasm-opt
// (on the PATH, or WASM_OPT=<path to wasm-opt>) and checked to be plain 1.0.
// Output: core-legacy/ (a copy of the package with the new .wasm and glue);
// the TV builds use it (webpack alias, CORE_WEB_DIR).

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PACKAGE = path.dirname(require.resolve('@stremio/stremio-core-web/package.json', { paths: [ROOT] }));
const OUT = path.join(ROOT, 'core-legacy');

const readLeb = (bytes, offset) => {
    let value = 0;
    let shift = 0;
    let position = offset;
    for (;;) {
        const byte = bytes[position++];
        value += (byte & 0x7f) * 2 ** shift;
        shift += 7;
        if (byte < 0x80) return [value, position];
    }
};

const writeLeb = (value) => {
    const out = [];
    let rest = value;
    do {
        let byte = rest % 128;
        rest = Math.floor(rest / 128);
        if (rest > 0) byte |= 0x80;
        out.push(byte);
    } while (rest > 0);
    return Buffer.from(out);
};

// Removes "+reference-types" and "+multivalue" from the module's
// target_features section: wasm-bindgen only emits externref, and functions
// returning several values, when the module declares those features.
const DROPPED_FEATURES = ['reference-types', 'multivalue'];

const dropReferenceTypes = (wasm) => {
    const parts = [wasm.subarray(0, 8)];
    let offset = 8;
    let changed = false;
    while (offset < wasm.length) {
        const id = wasm[offset];
        const [size, start] = readLeb(wasm, offset + 1);
        const end = start + size;
        let section = wasm.subarray(offset, end);
        if (id === 0) {
            const [nameLength, nameStart] = readLeb(wasm, start);
            const name = wasm.subarray(nameStart, nameStart + nameLength).toString();
            if (name === 'target_features') {
                let [count, position] = readLeb(wasm, nameStart + nameLength);
                const features = [];
                for (let i = 0; i < count; i++) {
                    const prefix = wasm[position];
                    const [length, featureStart] = readLeb(wasm, position + 1);
                    features.push({ prefix, name: wasm.subarray(featureStart, featureStart + length).toString() });
                    position = featureStart + length;
                }
                const kept = features.filter((feature) => DROPPED_FEATURES.indexOf(feature.name) === -1);
                changed = kept.length !== features.length;
                const nameBytes = Buffer.from(name);
                const body = Buffer.concat([
                    writeLeb(nameBytes.length), nameBytes, writeLeb(kept.length),
                    ...kept.map((feature) => Buffer.concat([Buffer.from([feature.prefix]), writeLeb(Buffer.byteLength(feature.name)), Buffer.from(feature.name)])),
                ]);
                section = Buffer.concat([Buffer.from([0]), writeLeb(body.length), body]);
            }
        }
        parts.push(section);
        offset = end;
    }
    return { wasm: Buffer.concat(parts), changed };
};

// Rewrites the module without post-1.0 features (see the top of this file).
const lowerToMvp = (file) => {
    const wasmOpt = process.env.WASM_OPT || 'wasm-opt';
    const enable = ['sign-ext', 'nontrapping-float-to-int', 'bulk-memory', 'bulk-memory-opt', 'mutable-globals', 'multivalue', 'reference-types'].map((name) => `--enable-${name}`).join(' ');
    const lowered = `${file}.mvp`;
    try {
        execSync(`"${wasmOpt}" "${file}" ${enable} --signext-lowering --llvm-nontrapping-fptoint-lowering --llvm-memory-copy-fill-lowering -o "${lowered}"`, { stdio: 'inherit' });
    } catch (error) {
        console.warn('wasm-opt not found or failed: the core needs Chrome 75+ (set WASM_OPT to lower it for older TVs)');
        return;
    }
    // Validation fails if anything past WebAssembly 1.0 is left.
    execSync(`"${wasmOpt}" "${lowered}" --mvp-features -o "${lowered}.check"`, { stdio: 'inherit' });
    fs.rmSync(`${lowered}.check`);
    fs.renameSync(lowered, file);
    console.log('lowered to WebAssembly 1.0');
};

const main = () => {
    const core = process.argv[2];
    if (!core) throw new Error('usage: node scripts/build-core-legacy.js <stremio-core checkout>');
    const web = path.join(path.resolve(core), 'stremio-core-web');
    const built = path.join(path.resolve(core), 'target', 'wasm32-unknown-unknown', 'release', 'stremio_core_web.wasm');
    if (!fs.existsSync(built)) throw new Error(`${built} not found: build the core first (see the top of this script)`);

    const stripped = dropReferenceTypes(fs.readFileSync(built));
    const work = path.join(web, 'wasm_legacy');
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work);
    const input = path.join(work, 'stremio_core_web.wasm');
    fs.writeFileSync(input, stripped.wasm);
    console.log(stripped.changed ? `${DROPPED_FEATURES.join(', ')} removed from target_features` : 'nothing to remove from target_features');

    execSync(`wasm-bindgen --target web --no-typescript --out-dir wasm_build "${input}"`, { cwd: web, stdio: 'inherit' });
    execSync('npx babel wasm_build/stremio_core_web.js --config-file ./.babelrc --out-file wasm_legacy/stremio_core_web.js', { cwd: web, stdio: 'inherit' });

    const glue = fs.readFileSync(path.join(web, 'wasm_legacy', 'stremio_core_web.js'), 'utf8');
    if (glue.includes('externref')) throw new Error('the new glue still uses externref');

    fs.rmSync(OUT, { recursive: true, force: true });
    fs.cpSync(PACKAGE, OUT, { recursive: true, dereference: true });
    fs.copyFileSync(path.join(web, 'wasm_build', 'stremio_core_web_bg.wasm'), path.join(OUT, 'stremio_core_web_bg.wasm'));
    lowerToMvp(path.join(OUT, 'stremio_core_web_bg.wasm'));
    fs.copyFileSync(path.join(web, 'wasm_legacy', 'stremio_core_web.js'), path.join(OUT, 'stremio_core_web.js'));
    console.log(`Core for older TVs ready in ${path.relative(ROOT, OUT)}`);
};

if (require.main === module) {
    try {
        main();
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

module.exports = { dropReferenceTypes };
