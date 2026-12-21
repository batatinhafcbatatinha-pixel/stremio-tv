// AVPlay clears its time when it unloads after a network error.
// A Tizen torrent that fails to load is loaded again at the last position:
// twice, or up to MAX_RETRIES times while the streaming server still has
// peers for it. In rounds 3 and 4 on the Samsung the swarm choked the TV for
// minutes, the player gave up after ~3 min, and a new try played in 4-8 s:
// the pieces had come in meanwhile.
const RETRIES = 2;
const MAX_RETRIES = 8;
// After a jump AVPlay keeps reporting the old time until it gets there (or
// gives up); those reports must not become the position to reload at, or a
// failed seek reloads at the old spot (round 2 bug 1, seen again in round 4).
const NEAR_MS = 15000;
// With peers, a streak of failures is retried for at most this long.
const GIVE_UP_MS = 10 * 60 * 1000;
const TARGET_MS = 3 * 60 * 1000;

module.exports = (args, now = Date.now) => {
    let lastTime = args.time || 0;
    let retries = 0;
    let failingSince = 0;
    let target = null;
    let targetAt = 0;
    const eligible = (error) => args.platform === 'Tizen' && !!args.stream?.infoHash && error?.code === 3;
    return {
        position(time) {
            if (!Number.isFinite(time) || time <= 0) return;
            if (target !== null) {
                if (Math.abs(time - target) > NEAR_MS && now() - targetAt < TARGET_MS) return;
                target = null;
            }
            lastTime = time;
            // Playing again: a later stall gets the whole budget.
            retries = 0;
            failingSince = 0;
        },
        // A jump the user asked for: the position from now on.
        seek(time) {
            if (!Number.isFinite(time) || time < 0) return;
            target = time;
            targetAt = now();
            lastTime = time;
        },
        args,
        eligible,
        retry(error, peers = 0) {
            if (!eligible(error)) return null;
            if (!failingSince) failingSince = now();
            const patient = peers > 0 && now() - failingSince < GIVE_UP_MS;
            if (retries >= (patient ? MAX_RETRIES : RETRIES)) return null;
            retries += 1;
            return { ...args, time: lastTime };
        },
    };
};
