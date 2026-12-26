// The 2018-2019 LGs' player keeps 30 s of film in memory: 130 MB of a 26 GB
// film, and webOS closed the app. The TV's server is told how much there is,
// and holds the rest back (webos/server, /buffered).
import { useEffect } from 'react';
import { SMALL_TV } from '../common/smallTv';

const EVERY_MS = 500;

export const bufferedUrl = (serverUrl, stream, ahead, duration) =>
    `${serverUrl}${stream.infoHash}/${Number.isInteger(stream.fileIdx) ? stream.fileIdx : -1}/buffered?ahead=${ahead.toFixed(1)}&duration=${Math.round(duration)}`;

// 0 during a seek and while it waits: `buffered` still tells of before, and a
// film held back then never starts again.
export const aheadOf = (element) => {
    if (element.seeking || element.readyState < 3) return 0;
    for (let i = 0; i < element.buffered.length; i++) {
        if (element.buffered.start(i) <= element.currentTime + 1 && element.buffered.end(i) > element.currentTime) return element.buffered.end(i) - element.currentTime;
    }
    return 0;
};

const usePlayerBuffer = (containerRef, stream, serverUrl) => {
    useEffect(() => {
        if (!SMALL_TV || !stream || !serverUrl) return undefined;
        let asking = false;
        const timer = setInterval(() => {
            const element = containerRef.current && containerRef.current.querySelector('video');
            if (asking || !element || !(element.duration > 0)) return;
            asking = true;
            const done = () => {
                asking = false;
            };
            fetch(bufferedUrl(serverUrl, stream, aheadOf(element), element.duration)).then(done, done);
        }, EVERY_MS);
        return () => clearInterval(timer);
    }, [containerRef, stream, serverUrl]);
};

export default usePlayerBuffer;
