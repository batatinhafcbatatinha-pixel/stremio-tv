// What the player shows to Stremio Extensions, as on the web (each part only
// with its permission, checked in the host). Times go out in seconds.
import { useEffect, useRef, useState } from 'react';
import { extensionHost } from '../common/extensions/host';

const seconds = (ms) => (typeof ms !== 'number' || !isFinite(ms) ? null : Math.round(ms) / 1000);
const TIME_EVENT_MS = 1000;

const episodeOf = (videoId) => {
    const match = videoId ? /:(\d+):(\d+)$/.exec(videoId) : null;
    return match ? { season: Number(match[1]), episode: Number(match[2]) } : { season: null, episode: null };
};

const describe = ({ meta, videoId }) => (meta ? { id: meta.id, type: meta.type, name: meta.name, videoId, ...episodeOf(videoId) } : null);

const useExtensionsBridge = (args) => {
    const latest = useRef(args);
    latest.current = args;

    useEffect(() => {
        const unprovide = [
            extensionHost.provide('player', {
                getState: () => ({ time: seconds(latest.current.time), duration: seconds(latest.current.duration), paused: latest.current.paused }),
                play: () => latest.current.play(),
                pause: () => latest.current.pause(),
                seek: (value) => latest.current.seek(value * 1000),
            }),
            extensionHost.provide('meta', { current: () => describe(latest.current) }),
            extensionHost.provide('subtitles', {
                add: (track, extensionName) => latest.current.addExtraSubtitlesTracks([{
                    id: `EXT_${track.url}`, lang: track.lang, label: track.label, origin: extensionName, url: track.url, embedded: false,
                }]),
            }),
        ];
        return () => unprovide.forEach((stop) => stop());
    }, []);

    const lastTime = useRef(0);
    useEffect(() => {
        if (typeof args.time !== 'number') return;
        const now = Date.now();
        if (now - lastTime.current < TIME_EVENT_MS) return;
        lastTime.current = now;
        extensionHost.emit('player.time', { time: seconds(args.time), duration: seconds(args.duration) });
    }, [args.time, args.duration]);

    useEffect(() => {
        if (args.paused === true || args.paused === false) extensionHost.emit('player.state', { paused: args.paused });
    }, [args.paused]);

    useEffect(() => {
        if (args.ended) extensionHost.emit('player.ended', null);
    }, [args.ended]);

    const metaKey = args.meta ? `${args.meta.id}|${args.videoId || ''}` : null;
    useEffect(() => {
        if (metaKey !== null) extensionHost.emit('meta.change', describe(latest.current));
    }, [metaKey]);
};

// The buttons extensions put in the player (permission "ui.buttons").
export const useExtensionButtons = () => {
    const [buttons, setButtons] = useState(() => extensionHost.listButtons());
    useEffect(() => extensionHost.subscribeButtons(() => setButtons(extensionHost.listButtons())), []);
    return buttons;
};

export default useExtensionsBridge;
