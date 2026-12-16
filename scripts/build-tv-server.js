/* eslint-disable no-console */
// The TV's own streaming server (webos/server, Rust) for the TVs' ARM
// processors: node scripts/build-tv-server.js -> prints the binary's path.
// Cross-compiles with cargo-zigbuild (zig as the linker), static musl, so it
// runs on any 32-bit ARM TV. Needs: rustup target armv7-unknown-linux-musleabihf,
// cargo-zigbuild and zig (pip install ziglang is enough).
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CRATE = path.join(ROOT, 'webos', 'server');
const TARGET = 'armv7-unknown-linux-musleabihf';
const BINARY = path.join(CRATE, 'target', TARGET, 'release', 'stremio-tv-server');

// zig from PATH, ZIG, or the ziglang Python package.
const zigPath = () => {
    if (process.env.CARGO_ZIGBUILD_ZIG_PATH) return process.env.CARGO_ZIGBUILD_ZIG_PATH;
    try {
        execSync('zig version', { stdio: 'ignore' });
        return null;
    } catch {
        // not on PATH
    }
    for (const python of ['python', 'python3', 'py']) {
        try {
            const dir = execSync(`${python} -c "import ziglang,os;print(os.path.dirname(ziglang.__file__))"`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
            const exe = path.join(dir, process.platform === 'win32' ? 'zig.exe' : 'zig');
            if (fs.existsSync(exe)) return exe;
        } catch {
            // next
        }
    }
    throw new Error('zig not found: pip install ziglang (or put zig on PATH)');
};

const buildTvServer = () => {
    const zig = zigPath();
    const env = { ...process.env };
    if (zig) env.CARGO_ZIGBUILD_ZIG_PATH = zig;
    execSync(`cargo zigbuild --release --target ${TARGET}`, { cwd: CRATE, stdio: ['ignore', 'inherit', 'inherit'], env });
    if (!fs.existsSync(BINARY)) throw new Error(`${BINARY} not built`);
    return BINARY;
};

if (require.main === module) {
    try {
        console.log(buildTvServer());
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

module.exports = { buildTvServer, BINARY };
