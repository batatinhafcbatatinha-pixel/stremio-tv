// AVPlay clears its time when it unloads after a network error.
module.exports = (args) => {
    let lastTime = args.time || 0;
    let retries = 0;
    return {
        position(time) {
            if (Number.isFinite(time) && time > 0) lastTime = time;
        },
        retry(error) {
            // stremio-video STREAM_FAILED_TO_LOAD
            if (args.platform !== 'Tizen' || !args.stream?.infoHash || error.code !== 3 || retries >= 2) return null;
            retries += 1;
            return { ...args, time: lastTime };
        },
    };
};
