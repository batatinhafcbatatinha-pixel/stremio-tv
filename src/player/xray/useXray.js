// X-Ray on pause: who is on screen. The TV looks at the paused frame and
// compares the faces with the cast photos (tvFaces.js) or, when it cannot,
// the companion service does (stremio-subgen, POST /xray/faces). Movie credits can be fetched before the first pause.
// Animation has no faces to compare: as in the web fork, the characters
// named in the last minutes of the subtitle, with who voices them (the
// Brazilian dub's voices while the dub is playing).
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadCast } from './cast';
import { loadDubbing, withDubbing } from './dubbing';
import { ownUrl } from '../../common/tvMedia';
import { askFaces, learnCast } from './tvFaces';
import { openTvScenes } from '../tvFrames';
import { isListening } from '../subtitleSync/tvSpeech';
import { namedInScene, parseCues } from './scene';

// Wide enough for the faces at the back.
const SCENE_WIDTH = 1280;

export const isAnimation = (genres) => Array.isArray(genres) && genres.some((genre) => /^(animation|anima[cç][aã]o)$/i.test(String(genre)));

// The audio heard is Portuguese (a Brazilian dub): the selected audio
// track's language or, without tracks, the stream's name.
const PORTUGUESE = /^(pt|por|pob|pt[-_]?br|portugu[eê]s|portuguese|brazilian)/i;
export const isDubbedAudio = (trackLang, streamText) => {
    if (typeof trackLang === 'string' && trackLang.trim().length > 0 && !/^(und|unknown|default)$/i.test(trackLang.trim())) {
        return PORTUGUESE.test(trackLang.trim());
    }
    return typeof streamText === 'string' && /\bdublad[oa]\b|\bpt[-_. ]?br\b|portugu[eê]s|🇧🇷/i.test(streamText) && !/\blegendad[oa]\b/i.test(streamText);
};

const MAX_SUBTITLE = 2 * 1024 * 1024;
const subtitleCache = new Map();
const loadCues = (url) => {
    if (subtitleCache.has(url)) return subtitleCache.get(url);
    const request = fetch(url)
        .then((response) => (response.ok ? response.text() : ''))
        .then((text) => (text.length > MAX_SUBTITLE ? [] : parseCues(text)))
        .catch(() => []);
    subtitleCache.set(url, request);
    if (subtitleCache.size > 4) subtitleCache.delete(subtitleCache.keys().next().value);
    return request;
};

export const MAX_SCENE = 4;
// The frame after a seek while paused, and no request for a pause that is
// only a blink.
const SETTLE_MS = 300;
const TIMEOUT_MS = 40000;

const decodeEntities = (text) => String(text).replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, '\'').replace(/&quot;/g, '"');

// Members shown for a /xray/faces answer: named faces, left to right.
export const sceneFrom = (answer, cast) => {
    if (!answer || !Array.isArray(answer.faces) || !Array.isArray(cast)) return [];
    return answer.faces
        .filter((face) => face && Number.isInteger(face.actor) && cast[face.actor] && Array.isArray(face.box))
        .sort((a, b) => a.box[0] - b.box[0])
        .map((face) => cast[face.actor])
        .filter((member, index, all) => all.indexOf(member) === index)
        .slice(0, MAX_SCENE);
};

const useXray = ({ active, meta, videoId, mediaUrl, timeMs, companionUrl, onTv = false, subtitlesUrl = null, subtitlesContent = null, dubbed = false }) => {
    const [cast, setCast] = useState(null);
    const [scene, setScene] = useState([]);
    // The TV could not read this film: the PC is asked instead.
    const [tvFailed, setTvFailed] = useState(null);
    const local = onTv && mediaUrl !== null && tvFailed !== mediaUrl;
    const answers = useRef(new Map());
    const imdbId = meta ? meta.id : '';
    const type = meta ? meta.type : '';
    const billing = useMemo(() => ((meta && meta.links) || []).filter((link) => link.category === 'Cast').map((link) => decodeEntities(link.name)), [meta]);
    const genres = useMemo(() => (meta && Array.isArray(meta.genres) ? meta.genres : ((meta && meta.links) || []).filter((link) => link.category === 'Genres').map((link) => link.name)), [meta]);
    const animation = isAnimation(genres);
    const name = meta ? meta.name || '' : '';
    // The film as the seek strip reads it, kept open from the first pause on.
    const scenes = useRef(null);
    useEffect(() => () => {
        if (scenes.current) scenes.current.close();
        scenes.current = null;
    }, [mediaUrl]);
    const usable = active && !animation && (local || companionUrl !== null) && mediaUrl !== null;
    const [voices, setVoices] = useState(null);
    const [cues, setCues] = useState([]);

    // Animation: the cast with its voices, and the subtitle's lines.
    useEffect(() => {
        setVoices(null);
    }, [imdbId, videoId, dubbed]);
    useEffect(() => {
        if (!active || !animation || voices !== null || (type !== 'series' && type !== 'movie')) return undefined;
        let cancelled = false;
        const castRequest = loadCast(type, imdbId, videoId, billing, dubbed).catch(() => []);
        const dubRequest = dubbed ? loadDubbing(imdbId, name, type).catch(() => []) : Promise.resolve([]);
        Promise.all([castRequest, dubRequest]).then(([loaded, roles]) => {
            if (!cancelled) setVoices(roles.length > 0 ? withDubbing(loaded, roles) : loaded);
        });
        return () => {
            cancelled = true;
        };
    }, [active, animation, voices, type, imdbId, videoId, billing, name, dubbed]);
    useEffect(() => {
        if (animation && typeof subtitlesContent === 'string') {
            setCues(subtitlesContent.length <= MAX_SUBTITLE ? parseCues(subtitlesContent) : []);
            return undefined;
        }
        if (!animation || !subtitlesUrl) {
            setCues([]);
            return undefined;
        }
        if (!active) return undefined;
        let cancelled = false;
        loadCues(subtitlesUrl).then((loaded) => !cancelled && setCues(loaded));
        return () => {
            cancelled = true;
        };
    }, [active, animation, subtitlesUrl, subtitlesContent]);

    useEffect(() => {
        setCast(null);
        setScene([]);
        answers.current.clear();
    }, [imdbId, videoId, mediaUrl]);

    // Warm only cast metadata after playback settles. Do not decode a
    // video frame or run recognition until an actual pause.
    useEffect(() => {
        if (active || animation || !mediaUrl || cast !== null) return undefined;
        if (local ? type !== 'movie' && type !== 'series' : !companionUrl || type !== 'movie') return undefined;
        let cancelled = false;
        let timer;
        const warm = () => {
            // Not while the subtitles are being timed: both at once left the
            // Samsung without memory, and it ended the torrent server.
            if (local && isListening()) {
                timer = setTimeout(warm, 3000);
                return;
            }
            // The TV takes seconds per photo: it learns them before the pause.
            loadCast(type, imdbId, videoId, billing, dubbed, companionUrl).catch(() => [])
                .then((loaded) => !cancelled && local && learnCast(loaded));
        };
        timer = setTimeout(warm, local ? 20000 : 3500);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [active, animation, mediaUrl, local, companionUrl, type, imdbId, videoId, billing, dubbed, cast]);

    // The cast, the first time it is needed.
    useEffect(() => {
        if (!usable || cast !== null || (type !== 'series' && type !== 'movie')) return undefined;
        let cancelled = false;
        loadCast(type, imdbId, videoId, billing, dubbed, companionUrl).catch(() => []).then((loaded) => {
            if (!cancelled) setCast(loaded);
        });
        return () => {
            cancelled = true;
        };
    }, [usable, cast, type, imdbId, videoId, billing, dubbed, companionUrl]);

    // The faces of this frame (one answer per second of the video).
    const second = typeof timeMs === 'number' ? Math.floor(timeMs / 1000) : null;
    useEffect(() => {
        setScene([]);
        if (!usable || second === null || !cast || cast.length === 0) return undefined;
        if (answers.current.has(second)) {
            setScene(sceneFrom(answers.current.get(second), cast));
            return undefined;
        }
        if (local) {
            let cancel = null;
            let settle = null;
            const controller = typeof AbortController === 'function' ? new AbortController() : null;
            const look = () => {
                // The subtitles go first: the faces' model does not fit in the
                // Samsung's memory beside the one that listens for them.
                if (isListening()) {
                    settle = setTimeout(look, 1000);
                    return;
                }
                if (!scenes.current) scenes.current = openTvScenes(ownUrl(mediaUrl));
                const picture = scenes.current.frame(timeMs / 1000, SCENE_WIDTH, controller ? controller.signal : undefined).then(({ blob }) => blob);
                cancel = askFaces({ picture, cast, onAnswer: (answer) => {
                    if (answer.error) {
                        setTvFailed(mediaUrl);
                        return;
                    }
                    if (answer.done) answers.current.set(second, answer);
                    setScene(sceneFrom(answer, cast));
                } });
            };
            settle = setTimeout(look, SETTLE_MS);
            return () => {
                clearTimeout(settle);
                if (cancel) cancel();
                if (controller) controller.abort();
            };
        }
        if (!companionUrl) return undefined;
        let cancelled = false;
        let controller = null;
        let giveUp;
        // A second try on the same pause: the first one after the companion
        // starts can outlast the timeout while it loads its models.
        const ask = (attempt) => {
            controller = typeof AbortController === 'function' ? new AbortController() : null;
            const current = controller;
            giveUp = setTimeout(() => current && current.abort(), TIMEOUT_MS);
            fetch(`${companionUrl}/xray/faces`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ url: mediaUrl, time: Math.round(timeMs), cast: cast.map((member) => ({ actor: member.actor, photo: member.photo })) }),
                signal: current ? current.signal : undefined,
            })
                .then((response) => (response.ok ? response.json() : null))
                .catch(() => null)
                .then((answer) => {
                    clearTimeout(giveUp);
                    if (cancelled) return;
                    if (!answer && attempt === 0) {
                        ask(1);
                        return;
                    }
                    if (answer) answers.current.set(second, answer);
                    setScene(sceneFrom(answer, cast));
                });
        };
        const timer = setTimeout(() => ask(0), SETTLE_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
            clearTimeout(giveUp);
            if (controller) controller.abort();
        };
    }, [usable, local, second, timeMs, cast, companionUrl, mediaUrl, videoId]);

    const voiceScene = useMemo(() => {
        if (!animation || !voices || voices.length === 0 || typeof timeMs !== 'number') return [];
        const named = namedInScene(cues, timeMs / 1000, voices.map((member) => member.character));
        return named.map((index) => voices[index]).slice(0, MAX_SCENE);
    }, [animation, voices, cues, timeMs]);

    return animation ? { scene: voiceScene, voices: true, dubbed } : { scene, voices: false, dubbed: false };
};

export default useXray;
