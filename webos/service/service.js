// The TV's own streaming server, for playing torrents without a PC. webOS runs
// this service (Node 8) on demand; it starts the native server next to it
// (stremio-tv-server, Rust, built for ARM) on 127.0.0.1:11470 and keeps
// running while the app holds a "start" subscription. When webOS ends the
// service, the server notices its parent is gone and exits too.
/* eslint-disable no-var, prefer-arrow-callback, object-shorthand */
var Service = require('webos-service');
var childProcess = require('child_process');
var fs = require('fs');
var path = require('path');

var ID = 'io.github.batatinha.stremiotv.service';
var BINARY = 'stremio-tv-server';

var service = new Service(ID);
var child = null;
var cacheMB = 0;
var restart = false;
var setBudget = function (value) {
    var next = [200, 500, 1000, 2000].indexOf(value) >= 0 ? value : 0;
    if (cacheMB === next) return;
    cacheMB = next;
    if (child && !restart) {
        restart = true;
        child.kill('SIGTERM');
    }
};
var log = [];
var activity = null;
var subscribers = 0;

var remember = function (line) {
    log.push(line);
    if (log.length > 200) log.shift();
};

var mkdirp = function (dir) {
    if (fs.existsSync(dir)) return;
    mkdirp(path.dirname(dir));
    fs.mkdirSync(dir);
};

// The films' pieces are only for the current run. A run that ended badly on a
// full disk left them there, the folder refused the write test, and the server
// moved to the TV's memory for good: they go before the test.
var removeAll = function (target) {
    try {
        if (fs.lstatSync(target).isDirectory()) {
            fs.readdirSync(target).forEach(function (name) { removeAll(path.join(target, name)); });
            fs.rmdirSync(target);
        } else {
            fs.unlinkSync(target);
        }
    } catch (error) {
        if (error.code !== 'ENOENT') remember('cannot remove ' + target + ': ' + error.code);
    }
};

// Where the service may write (the binary's copy and the torrents): it runs
// as its own user in webOS's jail, so this is tried, not assumed. The disk
// first; /tmp is memory on a TV, the last resort.
var DATA = null;
var dataDir = function () {
    if (DATA !== null) return DATA;
    var candidates = [
        process.env.HOME && path.join(process.env.HOME, 'stremiotv-server'),
        '/media/developer/temp/stremiotv-server',
        '/media/internal/stremiotv-server',
        path.join(__dirname, 'data'),
        '/tmp/stremiotv-server',
    ].filter(Boolean);
    for (var i = 0; i < candidates.length; i += 1) {
        removeAll(path.join(candidates[i], 'cache'));
        try {
            mkdirp(candidates[i]);
            fs.writeFileSync(path.join(candidates[i], '.write-test'), 'ok');
            fs.unlinkSync(path.join(candidates[i], '.write-test'));
            DATA = candidates[i];
            return DATA;
        } catch (error) {
            remember('cannot write ' + candidates[i] + ': ' + error.code);
        }
    }
    throw new Error('no writable folder');
};

// The package does not keep the execute bit (it is built on Windows): run a
// copy that has it, refreshed when the app brings a new build.
var executable = function () {
    var source = path.join(__dirname, BINARY);
    var target = path.join(dataDir(), 'bin', BINARY);
    mkdirp(path.dirname(target));
    var fresh = !fs.existsSync(target) || fs.statSync(target).size !== fs.statSync(source).size ||
        fs.statSync(target).mtime.getTime() < fs.statSync(source).mtime.getTime();
    if (fresh) {
        fs.writeFileSync(target + '.tmp', fs.readFileSync(source));
        fs.chmodSync(target + '.tmp', 493); // 0755
        fs.renameSync(target + '.tmp', target);
    }
    return target;
};

var start = function () {
    if (child) return;
    var binary = executable();
    remember('starting ' + binary);
    var env = { PATH: process.env.PATH || '/usr/bin:/bin', TV_SERVER_LISTEN: '127.0.0.1:11470', TV_SERVER_EXIT_WITH_PARENT: '1' };
    // The native server reads the budget at startup. Keep its free-space
    // default on tmpfs, where a large disk override would consume TV RAM.
    if (cacheMB && dataDir().indexOf('/tmp/') !== 0) env.TV_SERVER_CACHE_MB = String(cacheMB);
    child = childProcess.spawn(binary, [path.join(dataDir(), 'cache')], { env: env, stdio: ['ignore', 'ignore', 'pipe'] });
    child.stderr.on('data', function (data) {
        String(data).split('\n').filter(Boolean).forEach(remember);
    });
    child.on('error', function (error) {
        remember('error: ' + error.message);
    });
    child.on('exit', function (code, signal) {
        remember('exited: ' + (signal || code));
        child = null;
        if (restart) {
            restart = false;
            try { start(); } catch (error) { remember(error.message); }
        }
    });
};

var keepAlive = function () {
    if (activity !== null) return;
    activity = 'pending';
    service.activityManager.create('stremio-tv-server', function (created) {
        activity = created;
    });
};

var letGo = function () {
    if (activity !== null && activity !== 'pending') service.activityManager.complete(activity);
    activity = null;
};

var status = function (lines) {
    var uid = typeof process.getuid === 'function' ? process.getuid() : null;
    return { returnValue: true, running: child !== null, data: DATA, uid: uid, home: process.env.HOME || null, log: log.slice(-(lines || 10)) };
};

// subscribe: true keeps the service, and the server, alive until the app
// cancels it or closes.
service.register('start', function (message) {
    try {
        setBudget(message.payload && message.payload.cacheMB);
        start();
    } catch (error) {
        remember('error: ' + error.message);
        message.respond({ returnValue: false, errorText: error.message, log: log.slice(-10) });
        return;
    }
    if (message.isSubscription) {
        subscribers += 1;
        keepAlive();
    }
    message.respond(status());
}, function () {
    subscribers = Math.max(0, subscribers - 1);
    if (subscribers === 0) letGo();
});

service.register('cache', function (message) {
    setBudget(message.payload && message.payload.cacheMB);
    message.respond({ returnValue: true, cacheMB: cacheMB });
});

service.register('status', function (message) {
    message.respond(status(message.payload && message.payload.lines));
});

service.register('stop', function (message) {
    restart = false;
    if (child) child.kill('SIGTERM');
    letGo();
    message.respond({ returnValue: true });
});

process.on('exit', function () {
    restart = false;
    if (child) child.kill('SIGTERM');
});
