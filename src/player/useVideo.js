// stremio-video in React: the TV's player (AVPlay on Samsung, the webOS one
// on LG, <video> elsewhere) and its state.
import { useCallback, useEffect, useRef, useState } from 'react';
import Video from '@stremio/stremio-video';
import torrentRecovery from './torrentRecovery';

const INITIAL = {
    stream: null,
    paused: null,
    time: null,
    duration: null,
    buffering: null,
    volume: null,
    muted: null,
    playbackSpeed: null,
    audioTracks: [],
    selectedAudioTrackId: null,
    subtitlesTracks: [],
    selectedSubtitlesTrackId: null,
    extraSubtitlesTracks: [],
    selectedExtraSubtitlesTrackId: null,
    extraSubtitlesDelay: null,
    videoParams: null,
};

// Peers the streaming server has for a torrent (0 when it cannot tell): a
// failed load is tried again longer while the swarm is still there.
const PEERS_TIMEOUT_MS = 2000;
export const serverPeers = (args) => {
    const base = typeof args?.streamingServerURL === 'string' ? args.streamingServerURL : null;
    const hash = args?.stream?.infoHash;
    if (!base || !hash || typeof fetch !== 'function') return Promise.resolve(0);
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => controller && controller.abort(), PEERS_TIMEOUT_MS);
    return fetch(`${base.replace(/\/?$/, '/')}${hash}/stats.json`, controller ? { signal: controller.signal } : undefined)
        .then((response) => (response.ok ? response.json() : null))
        .then((stats) => (stats && Number.isFinite(stats.peers) ? stats.peers : 0))
        .catch(() => 0)
        .then((peers) => {
            clearTimeout(timer);
            return peers;
        });
};

const useVideo = () => {
    const video = useRef(null);
    const recovery = useRef(null);
    const retryTimer = useRef(null);
    const containerRef = useRef(null);
    const [state, setState] = useState(INITIAL);
    const [error, setError] = useState(null);
    const [ended, setEnded] = useState(false);

    const dispatch = useCallback((action) => {
        if (!video.current || !containerRef.current) return;
        try {
            video.current.dispatch(action, { containerElement: containerRef.current });
        } catch (failure) {
            console.error('Video:', failure);
        }
    }, []);

    useEffect(() => {
        const instance = new Video();
        video.current = instance;
        const onPropChanged = (name, value) => {
            if (name === 'time') recovery.current?.position(value);
            setState((current) => (current[name] === value ? current : { ...current, [name]: value }));
        };
        instance.on('propChanged', onPropChanged);
        instance.on('propValue', onPropChanged);
        // Only critical errors stop playback (a subtitle that failed to load does not).
        instance.on('error', (failure) => {
            if (!failure?.critical) {
                console.warn('Video:', failure && failure.message);
                return;
            }
            if (retryTimer.current !== null) return;
            const session = recovery.current;
            if (!session || !session.eligible(failure)) {
                setError(failure);
                return;
            }
            // Holds the slot while the server is asked (no second retry).
            retryTimer.current = -1;
            serverPeers(session.args).then((peers) => {
                if (recovery.current !== session) return;
                const args = session.retry(failure, peers);
                if (!args) {
                    retryTimer.current = null;
                    setError(failure);
                    return;
                }
                retryTimer.current = setTimeout(() => {
                    retryTimer.current = null;
                    dispatch({ type: 'command', commandName: 'load', commandArgs: args });
                }, 3000);
            });
        });
        instance.on('ended', () => setEnded(true));
        instance.on('implementationChanged', (manifest) => {
            manifest.props.forEach((propName) => instance.dispatch({ type: 'observeProp', propName }, { containerElement: containerRef.current }));
        });
        return () => {
            clearTimeout(retryTimer.current);
            recovery.current = null;
            try {
                instance.destroy();
            } catch (failure) {
                console.error('Video destroy:', failure);
            }
        };
    }, []);

    const setProp = useCallback((propName, propValue) => dispatch({ type: 'setProp', propName, propValue }), [dispatch]);
    const command = useCallback((commandName, commandArgs) => dispatch({ type: 'command', commandName, commandArgs }), [dispatch]);

    return {
        containerRef,
        state,
        error,
        ended,
        load: (args) => {
            clearTimeout(retryTimer.current);
            retryTimer.current = null;
            recovery.current = torrentRecovery(args);
            setError(null);
            setEnded(false);
            command('load', args);
        },
        unload: () => {
            clearTimeout(retryTimer.current);
            retryTimer.current = null;
            recovery.current = null;
            command('unload');
        },
        addExtraSubtitlesTracks: (tracks) => command('addExtraSubtitlesTracks', { tracks }),
        setPaused: (paused) => setProp('paused', paused),
        setTime: (time) => {
            // A seek the TV's player then fails on (AVPlay drops a torrent
            // mid-jump) is retried at the new spot, not where it was before.
            recovery.current?.seek(time);
            setProp('time', time);
        },
        setPlaybackSpeed: (speed) => setProp('playbackSpeed', speed),
        setAudioTrack: (id) => setProp('selectedAudioTrackId', id),
        setSubtitlesTrack: (id) => {
            setProp('selectedExtraSubtitlesTrackId', null);
            setProp('selectedSubtitlesTrackId', id);
        },
        setExtraSubtitlesTrack: (id) => {
            setProp('selectedSubtitlesTrackId', null);
            setProp('selectedExtraSubtitlesTrackId', id);
        },
        setMuted: (muted) => setProp('muted', muted),
        setSubtitlesDelay: (delay) => setProp('extraSubtitlesDelay', delay),
        // The account's look for subtitles, on the file's own tracks and on
        // the added ones (the TV's player may ignore what it cannot draw).
        setSubtitlesStyle: ({ size, offset, textColor, backgroundColor, outlineColor }) => {
            if (typeof size === 'number') {
                setProp('subtitlesSize', size);
                setProp('extraSubtitlesSize', size);
            }
            if (typeof offset === 'number') {
                setProp('subtitlesOffset', offset);
                setProp('extraSubtitlesOffset', offset);
            }
            [['TextColor', textColor], ['BackgroundColor', backgroundColor], ['OutlineColor', outlineColor]].forEach(([name, value]) => {
                if (typeof value !== 'string') return;
                setProp(`subtitles${name}`, value);
                setProp(`extraSubtitles${name}`, value);
            });
        },
    };
};

export default useVideo;
