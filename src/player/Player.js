// The player. Controls in the official TV layout: play/pause and next on
// top, the time bar, then subtitles, audio, speed and episodes below.
// With the controls hidden, left/right seek at once and OK pauses; Back
// hides the controls, then leaves.
import PreparationNotice from '../common/PreparationNotice';
import { playbackWidth, readPreparation, readBufferSeconds } from '../common/videoWidth';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import navigation from '../nav/navigation';
import useVideo from './useVideo';
import SeekBar from './SeekBar';
import { formatTime } from './formatTime';
import TrackMenu from './TrackMenu';
import { readColorKeys } from '../common/colorKeys';
import { PLAYBACK_SPEEDS, AB_OFF, markAB, abLoopTarget, abLabel, frameStepTarget } from './playbackControls';
import TechPanel from './TechPanel';
import useSkipSegments from './useSkipSegments';
import { takeNextSource, loadSourceQueue, readAutoFallback } from '../common/sourceIntelligence/sourceQueue';
import { titlePrefs, saveTitlePref, bestTrack } from '../common/trackPrefs';
import { cachedSubtitle, saveSubtitle, subtitleCacheKey } from '../common/subtitleCache';
import { resumePoint } from '../common/endTime';
import { createProgressSaver } from './saveProgress';
import EndTime from '../components/EndTime';
import useSeekFrames from './useSeekFrames';
import useSpriteFrames from './useSpriteFrames';
import usePlayerBuffer from './usePlayerBuffer';
import useExtensionsBridge, { useExtensionButtons } from './useExtensionsBridge';
import { extensionHost } from '../common/extensions/host';
import { backgroundTimes, BACKGROUND_STEP, landingTime, warmTorrent, prepareSeek, PREPARE_DELAY_MS } from './seekFrames';
import { STRIP_OFFSETS } from './SeekStrip';

import { neighbourHref } from '../common/channels';
import { offerAt } from './skipSegments';
import Button from '../components/Button';
import { go } from '../router';
import { t, isPortuguese } from '../common/i18n';
import { menuTracks, languageRows, providerGroups, languageName, preferredLanguage, trackLanguage, UNKNOWN } from './subtitleMenu';
import { platformName, videoPlatform } from '../common/platform';
import useWatchParty from './party/useWatchParty';
import { roomCode, validRoom, partyFromHash, hashWithParty, serverFromHash, takePendingParty, clearPendingParty } from './party/watchParty';
import { savedAvatar, saveAvatar } from './party/avatarModel';
import PartyTheater from './party/PartyTheater';
import PartyInvite from './party/PartyInvite';
import TextPrompt from '../components/TextPrompt';
import useXray from './xray/useXray';
import XrayPanel from './xray/XrayPanel';
import { isDubbedAudio } from './xray/useXray';
import { isTvServer, pcServerUrl } from '../common/serverAddress';
import { companionServiceUrl } from '../common/companion';
import { ownUrl, tvDoes } from '../common/tvMedia';
import { streamMediaUrl } from '../common/streamMediaUrl';
import useAutoSubtitles from './useAutoSubtitles';
import { automaticSubtitle, languageRank, readSecondary } from './subtitlePriority';
import useHumanSubtitles from './useHumanSubtitles';
import useSubtitleGeneration from './useSubtitleGeneration';
import BufferingStatus from './BufferingStatus';
import useLearnSpeed from './useLearnSpeed';
import { profileOfModel } from '../common/sourceIntelligence/serverProfile';
import styles from './Player.less';

// Sala de cinema (Xbox 360 party style): an option of the party, off
// until chosen, as in the web; without it the party looks as before.
const PARTY_THEATER_KEY = 'party.theater';
const readTheater = () => {
    try {
        return window.localStorage.getItem(PARTY_THEATER_KEY) === '1';
    } catch (error) {
        return false;
    }
};

const HIDE_AFTER = 5000;
const SYNC_EVERY = 5000;


// The jump of the account's setting (1-30 s, "Saltos" in Settings), bigger
// the longer a direction is held.
const seekStep = (repeats, base = 10000) => (repeats < 4 ? base : repeats < 10 ? Math.max(base, 30000) : 60000);


const languageMatches = (lang, wanted) => {
    if (typeof lang !== 'string' || typeof wanted !== 'string') return false;
    const a = lang.toLowerCase();
    const b = wanted.toLowerCase();
    const pt = /^(pt|por|pob|pt-br|ptbr)/;
    return a === b || (pt.test(a) && pt.test(b));
};

const Player = ({ params }) => {
    const [preparation, setPreparation] = useState(null);
    const [stream, setStream] = useState(null);
    useEffect(() => {
        let cancelled = false;
        core.transport.decodeStream(params.stream)
            .then((decoded) => !cancelled && setStream(decoded))
            .catch(() => !cancelled && setStream(false));
        return () => {
            cancelled = true;
        };
    }, [params.stream]);

    const action = useMemo(() => {
        if (!stream) return null;
        const { type, id, videoId, streamTransportUrl, metaTransportUrl } = params;
        return {
            action: 'Load',
            args: {
                model: 'Player',
                args: {
                    stream,
                    streamRequest: streamTransportUrl && type && videoId ? { base: streamTransportUrl, path: { resource: 'stream', type, id: videoId, extra: [] } } : null,
                    metaRequest: metaTransportUrl && type && id ? { base: metaTransportUrl, path: { resource: 'meta', type, id, extra: [] } } : null,
                    subtitlesPath: type && videoId ? { resource: 'subtitles', type, id: videoId, extra: [] } : null,
                },
            },
        };
    }, [stream, params]);
    const player = useModelState({ model: 'player', action });
    const server = useModelState({ model: 'streaming_server' });
    const ctx = useModelState({ model: 'ctx' });
    const settings = ctx?.profile?.settings ?? {};
    const seekBase = settings.seekTimeDuration > 0 ? settings.seekTimeDuration : 10000;
    const addonNameFor = (base) => {
        const addon = (ctx?.profile?.addons ?? []).find((item) => item.transportUrl === base);
        return addon ? addon.manifest.name : null;
    };
    const video = useVideo();
    const state = video.state;

    // Watch party: `?party=CODE` in the player link joins a room; so does an
    // invite opened on the title page before this video started.
    const [partyJoin] = useState(() => {
        const room = partyFromHash(window.location.hash);
        if (room !== null) return { room, server: serverFromHash(window.location.hash), invited: false };
        let pending = null;
        try {
            pending = takePendingParty(window.sessionStorage);
        } catch (error) {
            pending = null;
        }
        return pending !== null ? { ...pending, invited: true } : { room: null, server: null, invited: false };
    });
    const [partyRoom, setPartyRoom] = useState(partyJoin.room);
    const partyServer = partyRoom !== null && partyRoom === partyJoin.room ? partyJoin.server : null;
    useEffect(() => {
        try {
            clearPendingParty(window.sessionStorage);
        } catch (error) {
            // sessionStorage unavailable
        }
        if (partyJoin.invited) window.history.replaceState(window.history.state, '', hashWithParty(window.location.hash, partyJoin.room, partyJoin.server));
    }, []);
    const [partyInviteOpen, setPartyInviteOpen] = useState(false);
    const [partyTheater, setPartyTheater] = useState(readTheater);
    const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
    const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
    const [partyAvatar, setPartyAvatar] = useState(savedAvatar);
    const [joinPromptOpen, setJoinPromptOpen] = useState(false);
    const [joinError, setJoinError] = useState(null);
    const user = ctx?.profile?.auth?.user ?? null;
    const partyName = (user && (user.fullname || (user.email || '').split('@')[0])) || t('WATCH_PARTY_GUEST');
    const watchParty = useWatchParty({
        room: partyRoom,
        name: partyName,
        avatar: partyAvatar,
        server: partyServer,
        media: window.location.hash.split('?')[0],
        streamingServerUrl: server && server.selected ? server.selected.transportUrl : null,
        paused: state.paused,
        time: state.time,
        setPaused: video.setPaused,
        setTime: video.setTime,
    });
    const setRoom = useCallback((room) => {
        setPartyRoom(room);
        window.history.replaceState(window.history.state, '', hashWithParty(window.location.hash, room));
    }, []);
    const onAvatarSave = useCallback((code) => {
        saveAvatar(code);
        setPartyAvatar(code);
        setAvatarEditorOpen(false);
    }, []);
    const theaterActive = partyRoom !== null && partyTheater && watchParty.status === 'on';
    const partyOverlayRef = useRef(false);
    partyOverlayRef.current = partyInviteOpen || avatarEditorOpen || emoteWheelOpen || joinPromptOpen;
    const theaterRef = useRef(theaterActive);
    theaterRef.current = theaterActive;
    // Samsung: AVPlay draws the film on its own plane, full screen, under
    // the page; in the Sala de cinema its rect follows the screen by hand.
    const videoOpen = state.stream !== null && state.duration !== null;
    useEffect(() => {
        const avplay = window.webapis && window.webapis.avplay;
        if (!avplay || !videoOpen) return undefined;
        const place = () => {
            try {
                const layer = video.containerRef.current;
                if (!theaterActive || !layer) {
                    avplay.setDisplayRect(0, 0, window.innerWidth, window.innerHeight);
                    return;
                }
                const box = layer.getBoundingClientRect();
                avplay.setDisplayRect(Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height));
            } catch (error) {
                // Not open yet: the player sets the full screen when it opens.
            }
        };
        const frame = requestAnimationFrame(place);
        return () => cancelAnimationFrame(frame);
    }, [theaterActive, videoOpen, state.stream]);
    useEffect(() => {
        if (!theaterActive) {
            setEmoteWheelOpen(false);
            setAvatarEditorOpen(false);
        }
    }, [theaterActive]);

    // Load the video once the core has the stream and the server is known.
    const loadedFor = useRef(null);
    useEffect(() => {
        if (!player || !player.stream || player.stream.type !== 'Ready' || server === null) return;
        const key = JSON.stringify(player.selected?.stream ?? null);
        if (loadedFor.current === key) return;
        loadedFor.current = key;
        const library = player.libraryItem;
        const resumeAt = resumePoint(library, params.videoId);
        setPreparation(null);
        video.load({
            stream: { ...player.stream.content, subtitles: [] },
            autoplay: true,
            time: resumeAt,
            maxWidth: playbackWidth(),
            prepareBeforePlay: readPreparation(),
            bufferSeconds: readBufferSeconds(),
            onPreparation: setPreparation,
            forceTranscoding: false,
            maxAudioChannels: settings.surroundSound ? 32 : 2,
            hardwareDecoding: true,
            platform: videoPlatform(),
            streamingServerURL: server.baseUrl && server.selected ? server.selected.transportUrl : null,
            seriesInfo: player.seriesInfo,
            mediaTitle: player.title,
        });
    }, [player, server]);

    // The file's hash, size and name: the core asks the subtitle addons with
    // them (some find nothing without).
    useEffect(() => {
        if (state.videoParams === null || state.videoParams === undefined) return;
        core.dispatch({ action: 'Player', args: { action: 'VideoParamsChanged', args: { videoParams: state.videoParams } } }, 'player');
    }, [state.videoParams]);

    const subtitleStream = player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null;
    // The subtitle chosen last time for this file, already in time (see
    // common/subtitleCache.js): shown and selected as soon as the video is
    // there; the same text lined up again later is not listed twice.
    const pickedSubtitles = useRef(false);
    const subtitlePreference = settings.subtitlesLanguage;
    const secondaryLanguage = useMemo(readSecondary, [params.videoId]);
    const [requestedLanguage, requestLanguage] = useState(null);
    const manualTrack = useRef(null);
    const autoTrack = useRef(null);
    const cacheKey = subtitleCacheKey(params.videoId || params.id, subtitleStream);
    const cached = useRef({ key: null, track: null });
    if (cached.current.key !== cacheKey) cached.current = { key: cacheKey, track: cachedSubtitle(cacheKey) };
    const addedTracks = useRef(new Map());
    const addTracks = useCallback((tracks) => {
        const cachedContent = cached.current.track ? cached.current.track.content : null;
        const fresh = tracks.filter((track) => cachedContent === null || track.content !== cachedContent);
        fresh.forEach((track) => addedTracks.current.set(track.id, track));
        if (fresh.length) video.addExtraSubtitlesTracks(fresh);
    }, [video.addExtraSubtitlesTracks]);
    const cacheShown = useRef(null);
    useEffect(() => {
        const track = cached.current.track;
        if (state.stream === null || !track || cacheShown.current === cacheKey) return;
        cacheShown.current = cacheKey;
        if (titlePrefs(params.id).subtitles === 'off') return;
        const id = `CACHED_${String(track.id).replace(/^(CACHED_)+/, '')}`;
        addedTracks.current.set(id, { ...track, id });
        video.addExtraSubtitlesTracks([{ ...track, id, exclusive: true, embedded: false }]);
    }, [state.stream, cacheKey]);
    // A lined-up subtitle on screen is kept for next time.
    useEffect(() => {
        const id = state.selectedExtraSubtitlesTrackId;
        const track = typeof id === 'string' ? addedTracks.current.get(id) : null;
        if (track && typeof track.content === 'string') saveSubtitle(cacheKey, track);
    }, [state.selectedExtraSubtitlesTrackId, cacheKey]);
    useLearnSpeed(subtitleStream, server && server.selected ? server.selected.transportUrl : null, profileOfModel(server).kind);
    const [scrubbing, setScrubbing] = useState(false);
    const queueSubtitles = useAutoSubtitles({
        cachedTrack: cached.current.track,
        deferAudio: scrubbing || (state.paused && !requestedLanguage),
        positionMs: state.time,
        buffering: state.buffering,
        preferredLanguage: subtitlePreference,
        secondaryLanguage,
        requestedLanguage,
        embeddedTracks: state.subtitlesTracks,
        stream: subtitleStream,
        serverUrl: server && server.selected ? server.selected.transportUrl : null,
        companionUrl: companionServiceUrl(server && server.selected ? server.selected.transportUrl : null),
        duration: state.duration,
        active: state.stream !== null,
        tracks: player?.subtitles,
        streamTracks: subtitleStream?.subtitles,
        addTracks,
        unverifiedLabel: t('SUBTITLES_UNVERIFIED'),
    });

    // The account's subtitle size and colours, once the video is there and
    // whenever they change (Settings, or another device of the account).
    useEffect(() => {
        if (state.stream === null) return;
        video.setSubtitlesStyle({
            size: settings.subtitlesSize,
            offset: settings.subtitlesOffset,
            textColor: settings.subtitlesTextColor,
            backgroundColor: settings.subtitlesBackgroundColor,
            outlineColor: settings.subtitlesOutlineColor,
        });
    }, [state.stream, settings.subtitlesSize, settings.subtitlesOffset, settings.subtitlesTextColor, settings.subtitlesBackgroundColor, settings.subtitlesOutlineColor]);

    // Follow the configured order as sources arrive. A manual selection
    // may only be upgraded to a synchronized copy of that exact release.
    useEffect(() => {
        if (state.stream === null) {
            autoTrack.current = null;
            cacheShown.current = null;
            return;
        }
        if (pickedSubtitles.current) {
            const id = manualTrack.current;
            if (id && id.startsWith('UNVERIFIED_')) {
                const synced = 'AUTOSYNC_' + id.slice('UNVERIFIED_'.length);
                if (state.extraSubtitlesTracks.some(track => track.id === synced)) {
                    manualTrack.current = synced;
                    video.setExtraSubtitlesTrack(synced);
                }
            }
            return;
        }
        if (titlePrefs(params.id).subtitles === 'off') return;
        const choice = automaticSubtitle(state.subtitlesTracks, state.extraSubtitlesTracks, subtitlePreference, secondaryLanguage);
        if (!choice || autoTrack.current === choice.id) return;
        autoTrack.current = choice.id;
        if (choice.internal) video.setSubtitlesTrack(choice.id);
        else video.setExtraSubtitlesTrack(choice.id);
    }, [state.stream, state.subtitlesTracks, state.extraSubtitlesTracks, subtitlePreference, secondaryLanguage]);

    // Progress to the core (library, continue watching).
    const lastSync = useRef(0);
    const progressSaver = useMemo(() => createProgressSaver(), [params.stream, params.videoId]);
    useEffect(() => {
        if (typeof state.time !== 'number' || Date.now() - lastSync.current < SYNC_EVERY) return;
        lastSync.current = Date.now();
        core.dispatch({ action: 'Player', args: { action: 'TimeChanged', args: { time: Math.round(state.time), duration: Math.round(state.duration ?? 0), device: platformName() } } }, 'player');
        if (progressSaver(state.paused)) core.dispatch({ action: 'Player', args: { action: 'PausedChanged', args: { paused: false } } }, 'player');
    }, [state.time]);
    useEffect(() => {
        if (typeof state.paused !== 'boolean') return;
        core.dispatch({ action: 'Player', args: { action: 'PausedChanged', args: { paused: state.paused } } }, 'player');
    }, [state.paused]);

    const nextHref = player?.nextVideo?.deepLinks?.player ?? null;
    const nextHrefRef = useRef(nextHref);
    nextHrefRef.current = nextHref;
    useEffect(() => {
        if (!video.ended) return;
        core.dispatch({ action: 'Player', args: { action: 'Ended' } }, 'player');
        if (nextHref) {
            core.dispatch({ action: 'Player', args: { action: 'NextVideo' } }, 'player');
            window.location.replace(nextHref);
        } else {
            window.history.back();
        }
    }, [video.ended]);

    // Skip intro / recap, and the next episode in the credits.
    const skip = useSkipSegments({
        episodeId: params.videoId,
        duration: state.duration,
        time: state.time,
        stream: player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null,
        serverUrl: server && server.selected ? server.selected.transportUrl : null,
    });
    // Subtitles made by people, from the local service (if there is one).
    useHumanSubtitles({
        stremioId: params.videoId || params.id || null,
        companionUrl: companionServiceUrl(server && server.selected ? server.selected.transportUrl : null),
        videoParams: state.videoParams,
        duration: state.duration,
        addExtraSubtitlesTracks: queueSubtitles,
        exactLabel: t('SUBTITLES_EXACT'),
        origin: t('SUBTITLES_HUMAN'),
    });
    // "Gerar legenda com IA": the local service transcribes and translates.
    const aiSubtitles = useSubtitleGeneration({
        stream: player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null,
        serverUrl: server && server.selected ? server.selected.transportUrl : null,
        stremioId: params.videoId || params.id || null,
        subtitlesLanguage: settings.subtitlesLanguage || null,
        interfaceLanguage: settings.interfaceLanguage || null,
        addExtraSubtitlesTracks: video.addExtraSubtitlesTracks,
        onTrackSelected: (track) => {
            manualTrack.current = null;
            pickedSubtitles.current = true;
            video.setExtraSubtitlesTrack(track.id);
        },
    });

    // Audio language: the one chosen for this title, else the account's.
    const pickedAudio = useRef(false);
    useEffect(() => {
        if (pickedAudio.current || state.audioTracks.length < 2) return;
        pickedAudio.current = true;
        const wanted = titlePrefs(params.id).audio || settings.audioLanguage;
        const best = wanted ? bestTrack(state.audioTracks, wanted) : null;
        if (best && best.id !== state.selectedAudioTrackId) video.setAudioTrack(best.id);
    }, [state.audioTracks]);
    const [dismissed, setDismissed] = useState({});
    const [introStart, setIntroStart] = useState(null); // marking the intro by hand
    const offer = offerAt(skip.segments, state.time, nextHref !== null, dismissed);
    const offerRef = useRef(offer);
    offerRef.current = offer;
    const takeOffer = useCallback(() => {
        const current = offerRef.current;
        if (!current) return;
        if (current.kind === 'skip') {
            video.setTime(current.target.to);
            // The TV may land some seconds early, on the frame before: the
            // button does not come back for them.
            const { type } = current.target;
            setDismissed((all) => ({ ...all, [type]: true }));
            setTimeout(() => setDismissed((all) => ({ ...all, [type]: false })), 12000);
            core.dispatch({ action: 'Player', args: { action: 'Seek', args: { time: Math.round(current.target.to), duration: Math.round(durationRef.current ?? 0), device: platformName() } } }, 'player');
        } else if (nextHref) {
            core.dispatch({ action: 'Player', args: { action: 'NextVideo' } }, 'player');
            window.location.replace(nextHref);
        }
    }, [nextHref]);
    const dismissOffer = useCallback(() => {
        const current = offerRef.current;
        if (current) setDismissed((all) => ({ ...all, [current.kind === 'skip' ? current.target.type : 'outro']: true }));
    }, []);
    const markIntro = () => {
        const time = timeRef.current;
        if (typeof time !== 'number') return;
        if (introStart === null) {
            setIntroStart(time);
        } else {
            if (time > introStart) skip.mark('intro', introStart, time);
            setIntroStart(null);
        }
    };

    // Controls visibility.
    const [visible, setVisible] = useState(true);
    const [menu, setMenu] = useState(null); // 'subtitles' | 'audio' | 'speed' | null
    // Subtitles menu: null lists the languages, a key lists that language's
    // tracks. It opens on the language playing, else the account's one when
    // there are subtitles in it, else on the list.
    const [subtitleLanguage, setSubtitleLanguage] = useState(null);
    const openingLanguage = useRef(() => null);
    useEffect(() => {
        setSubtitleLanguage(menu === 'subtitles' ? openingLanguage.current() : null);
    }, [menu]);
    const hideTimer = useRef(null);
    const pausedRef = useRef(state.paused);
    pausedRef.current = state.paused;
    const show = useCallback(() => {
        setVisible(true);
        clearTimeout(hideTimer.current);
        hideTimer.current = setTimeout(() => {
            if (pausedRef.current === false) setVisible(false);
        }, HIDE_AFTER);
    }, []);
    useEffect(() => {
        if (state.paused === false) show();
        if (state.paused === true) {
            clearTimeout(hideTimer.current);
            setVisible(true);
        }
    }, [state.paused]);
    useEffect(() => () => clearTimeout(hideTimer.current), []);

    // Seeking (Netflix style): the first left/right, pressed or held, pauses
    // the video and opens the scene strip, which stays until OK plays from
    // the chosen point or Back goes back to where it was.
    const [pendingTime, setPendingTime] = useState(null);
    const seekTimer = useRef(null);
    const repeats = useRef(0);
    const lastSeekKey = useRef(0);
    const timeRef = useRef(state.time);
    timeRef.current = state.time;
    const durationRef = useRef(state.duration);
    durationRef.current = state.duration;
    const pendingRef = useRef(null);
    // { origin, wasPlaying } while choosing a position.
    const scrubRef = useRef(null);
    const scrubDirection = useRef(1);
    const stripTime = scrubbing ? pendingTime : null;
    const startScrub = useCallback(() => {
        if (scrubRef.current !== null) return;
        scrubRef.current = { origin: timeRef.current, wasPlaying: pausedRef.current === false };
        if (pausedRef.current === false) video.setPaused(true);
        setScrubbing(true);
    }, []);
    const endScrub = useCallback(() => {
        clearTimeout(seekTimer.current);
        scrubRef.current = null;
        setScrubbing(false);
        pendingRef.current = null;
        setPendingTime(null);
        repeats.current = 0;
    }, []);
    const moveTo = useCallback((time) => {
        const duration = durationRef.current ?? Infinity;
        const next = Math.max(0, Math.min(duration - 1000, time));
        pendingRef.current = next;
        setPendingTime(next);
    }, []);
    // The moment of the picture in the middle of the strip, once there is one.
    const framesRef = useRef(null);
    const landing = useCallback(() => {
        const target = pendingRef.current;
        const pictured = framesRef.current && framesRef.current.timeAt ? framesRef.current.timeAt(target) : null;
        return landingTime(target, pictured, scrubRef.current && scrubRef.current.origin);
    }, []);
    // OK: seek there and play.
    const commitSeek = useCallback(() => {
        clearTimeout(seekTimer.current);
        if (pendingRef.current !== null) {
            const time = landing();
            video.setTime(time);
            core.dispatch({ action: 'Player', args: { action: 'Seek', args: { time: Math.round(time), duration: Math.round(durationRef.current ?? 0), device: platformName() } } }, 'player');
        }
        const scrub = scrubRef.current;
        endScrub();
        if (scrub !== null) video.setPaused(false);
    }, [endScrub, landing]);
    // Back: where it was, playing again if it was.
    const cancelScrub = useCallback(() => {
        const scrub = scrubRef.current;
        endScrub();
        if (scrub !== null && scrub.wasPlaying) video.setPaused(false);
    }, [endScrub]);
    // The stream when it plays from the torrent server inside the TV.
    const localTorrent = useRef(null);
    // Only OK goes there. Meanwhile the TV's server fetches the chosen point,
    // so it plays sooner.
    const prepareTarget = useCallback(() => {
        clearTimeout(seekTimer.current);
        const local = localTorrent.current;
        if (local !== null) seekTimer.current = setTimeout(() => prepareSeek(local.stream, local.serverUrl, landing()), PREPARE_DELAY_MS);
    }, [landing]);
    // 0-9: 0-90% of the video (waits for OK too).
    const jumpTo = useCallback((digit) => {
        startScrub();
        moveTo((digit / 10) * durationRef.current);
        prepareTarget();
    }, [startScrub, moveTo, prepareTarget]);
    const seekBy = useCallback((direction) => {
        const now = Date.now();
        repeats.current = now - lastSeekKey.current < 400 ? repeats.current + 1 : 0;
        lastSeekKey.current = now;
        scrubDirection.current = direction;
        startScrub();
        moveTo((pendingRef.current ?? timeRef.current ?? 0) + direction * seekStep(repeats.current, seekBase));
        prepareTarget();
    }, [startScrub, moveTo, seekBase, prepareTarget]);
    useEffect(() => () => clearTimeout(seekTimer.current), []);

    // Scene strip while choosing (when the streaming server can cut frames):
    // the target and two scenes each side, one seek step apart (10 s at
    // least). Loaded target first, then its neighbours, then the next step
    // the arrows are heading to.
    const stripGap = Math.max(10000, seekStep(repeats.current, seekBase));
    const inside = (value) => value >= 0 && (!(state.duration > 0) || value < state.duration);
    const strip = stripTime !== null ? STRIP_OFFSETS.map((offset) => stripTime + offset * stripGap).map((value) => (inside(value) ? value : null)) : [];
    const ahead = stripTime !== null ? [stripTime + 3 * stripGap * scrubDirection.current].filter(inside) : [];
    const minute = typeof state.time === 'number' ? Math.floor(state.time / BACKGROUND_STEP) : 0;
    // Not for torrents: every frame makes the server fetch pieces elsewhere.
    const isTorrent = Boolean(player && player.stream && player.stream.content && player.stream.content.infoHash);
    const background = useMemo(() => (isTorrent ? [] : backgroundTimes(minute * BACKGROUND_STEP, state.duration)), [isTorrent, minute, state.duration]);
    const readyStream = player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null;
    const serverUrl = server && server.selected ? server.selected.transportUrl : null;
    // Sheets of the whole video from the local service when it has them;
    // otherwise one frame at a time from the streaming server.
    const sprites = useSpriteFrames(isTorrent ? null : readyStream, serverUrl, state.duration);
    // The local TV engine has no ffmpeg. Only send torrent identifiers
    // to the configured PC and leave it free for faces while paused.
    const frameServer = isTorrent && isTvServer(serverUrl) ? pcServerUrl() : serverUrl;
    const tvStrip = isTorrent && readyStream && tvDoes('frames', serverUrl) ? ownUrl(streamMediaUrl(readyStream, serverUrl)) : null;
    localTorrent.current = isTorrent && readyStream && isTvServer(serverUrl) ? { stream: readyStream, serverUrl } : null;
    usePlayerBuffer(video.containerRef, isTorrent && isTvServer(serverUrl) ? readyStream : null, serverUrl);
    const warmed = useRef(null);
    useEffect(() => {
        // NO_SCENES: a package without the strip has nothing to ask the PC.
        if (process.env.NO_SCENES || !isTorrent || tvStrip || frameServer === serverUrl || !readyStream || warmed.current === readyStream.infoHash) return;
        warmed.current = readyStream.infoHash;
        warmTorrent(readyStream, frameServer);
    }, [isTorrent, tvStrip, frameServer, serverUrl, readyStream]);
    const wanted = stripTime === null ? (state.paused ? [] : background) : [strip[2], strip[1], strip[3], strip[0], strip[4]].concat(ahead);
    const single = useSeekFrames(readyStream, frameServer, sprites.available || (state.buffering && stripTime === null) ? [] : wanted, { times: strip, gap: stripGap }, tvStrip, state.time > 0 && !state.buffering);
    const frames = sprites.available ? sprites : single;
    framesRef.current = frames;
    // The picture came after the arrow: the TV's server prepares its moment.
    const picturedTime = stripTime !== null && frames.timeAt ? frames.timeAt(stripTime) : null;
    useEffect(() => {
        if (picturedTime !== null) prepareTarget();
    }, [picturedTime, prepareTarget]);

    const togglePaused = useCallback(() => {
        if (typeof pausedRef.current === 'boolean') video.setPaused(!pausedRef.current);
    }, []);

    // Remote keys before navigation.
    const visibleRef = useRef(visible);
    visibleRef.current = visible;
    const metaRef = useRef(null);
    const preparingRef = useRef(false);
    preparingRef.current = Boolean(preparation);
    const colorKeyRef = useRef(() => undefined);
    const menuRef = useRef(menu);
    menuRef.current = menu;
    useEffect(() => navigation.intercept((key) => {
        // Leave OK and Back to the active dialog and suppress transport shortcuts.
        if (preparingRef.current) return key !== 'enter' && key !== 'back';
        if (menuRef.current !== null) return false;
        if (partyOverlayRef.current) return true;
        // Choosing a position: arrows move it, OK plays from it, Back undoes.
        if (scrubRef.current !== null) {
            if (key === 'left' || key === 'right' || key === 'rewind' || key === 'forward') {
                seekBy(key === 'left' || key === 'rewind' ? -1 : 1);
                return true;
            }
            if (key.indexOf('digit') === 0 && durationRef.current > 0) {
                jumpTo(Number(key.slice(5)));
                return true;
            }
            if (key === 'enter' || key === 'play' || key === 'playPause') {
                commitSeek();
                show();
                return true;
            }
            if (key === 'back' || key === 'stop' || key === 'pause') {
                cancelScrub();
                show();
                return true;
            }
            return true;
        }
        switch (key) {
            case 'play': video.setPaused(false); show(); return true;
            case 'pause': video.setPaused(true); show(); return true;
            case 'playPause': togglePaused(); show(); return true;
            case 'rewind': seekBy(-1); show(); navigation.focusArea('player-seek'); return true;
            case 'forward': seekBy(1); show(); navigation.focusArea('player-seek'); return true;
            case 'stop': window.history.back(); return true;
            case 'nextTrack':
            case 'previousTrack':
            case 'channelUp':
            case 'channelDown': {
                // A channel: its neighbour. A series: CH+ is the next episode.
                const up = key === 'channelUp' || key === 'nextTrack';
                const href = neighbourHref(params.id, up ? 1 : -1, metaRef.current && metaRef.current.links);
                if (href) window.location.replace(href);
                else if (up && nextHrefRef.current) window.location.replace(nextHrefRef.current);
                return true;
            }
            case 'red':
            case 'green':
            case 'yellow':
            case 'blue':
                // Each colored key does what was chosen in Configurações.
                colorKeyRef.current(readColorKeys()[key]);
                return true;
            case 'info': show(); return true;
            default: break;
        }
        // 0-9: jump to 0-90% of the video.
        if (key.indexOf('digit') === 0 && durationRef.current > 0) {
            jumpTo(Number(key.slice(5)));
            show();
            navigation.focusArea('player-seek');
            return true;
        }
        if (!visibleRef.current && offerRef.current) {
            if (key === 'enter') {
                takeOffer();
                return true;
            }
            if (key === 'back') {
                dismissOffer();
                return true;
            }
        }
        if (!visibleRef.current) {
            if (key === 'left' || key === 'right') {
                seekBy(key === 'left' ? -1 : 1);
                show();
                navigation.focusArea('player-seek');
                return true;
            }
            if (key === 'enter') {
                togglePaused();
                show();
                return true;
            }
            if (key === 'back') return false;
            show();
            return true;
        }
        // Visible: on the time bar, left/right seek.
        const current = navigation.current;
        if ((key === 'left' || key === 'right') && current && current.hasAttribute('data-seek-bar')) {
            seekBy(key === 'left' ? -1 : 1);
            show();
            return true;
        }
        // OK on the time bar: play from the chosen point, or play/pause (a
        // seek by itself leaves the video paused there).
        if (key === 'enter' && current && current.hasAttribute('data-seek-bar')) {
            if (scrubRef.current !== null) commitSeek();
            else togglePaused();
            return true;
        }
        if (key === 'back') {
            if (state.paused === false || pausedRef.current === false) {
                setVisible(false);
                return true;
            }
            return false;
        }
        show();
        return false;
    }), []);

    const closeMenu = useCallback(() => setMenu(null), []);
    const openMenu = (name) => () => setMenu(name);

    const meta = player?.metaItem?.type === 'Ready' ? player.metaItem.content : null;
    metaRef.current = meta;
    const videoInfo = meta && Array.isArray(meta.videos) ? meta.videos.find((candidate) => candidate.id === params.videoId) : null;
    const title = meta ? meta.name : (player?.title ?? '');
    const subtitle = videoInfo && typeof videoInfo.season === 'number' ? `${t('SEASON')} ${videoInfo.season} · ${t('EPISODE_SHORT')} ${videoInfo.episode}${videoInfo.title ? ` · ${videoInfo.title}` : ''}` : null;
    const shownTime = pendingTime ?? state.time;

    // First the languages, then one language's tracks grouped by provider.
    const portuguese = isPortuguese();
    const subtitleTracks = menuTracks(state, t('SUBTITLES_IN_FILE'));
    openingLanguage.current = () => {
        const playing = subtitleTracks.find((track) => track.selected);
        if (playing) return playing.key;
        const preferred = preferredLanguage(subtitlePreference);
        return preferred && subtitleTracks.some((track) => track.key === preferred) ? preferred : null;
    };
    const subtitleGroups = subtitleLanguage === null ? [] : providerGroups(subtitleTracks, subtitleLanguage, portuguese);
    const languageHasSelection = subtitleGroups.some((group) => group.tracks.some((track) => track.selected));
    const subtitleOptions = subtitleLanguage === null ?
        [{ id: null, label: t('OFF'), selected: state.selectedSubtitlesTrackId === null && state.selectedExtraSubtitlesTrackId === null }]
            .concat(languageRows(subtitleTracks, portuguese).sort((a, b) =>
                languageRank({ lang: b.key }, subtitlePreference, secondaryLanguage) - languageRank({ lang: a.key }, subtitlePreference, secondaryLanguage)).map((row) => ({
                id: `lang:${row.key}`, label: row.name, detail: t(row.count === 1 ? 'SUBTITLES_COUNT_ONE' : 'SUBTITLES_COUNT', { count: row.count }), selected: row.selected,
            })))
        : [{ id: 'languages', label: `‹  ${t('SUBTITLES_LANGUAGES')}` }].concat(...subtitleGroups.map((group, groupIndex) => [{ header: group.provider || t('SUBTITLES_OTHER_PROVIDER') }]
            .concat(group.tracks.map((track, index) => ({
                id: track.id, label: track.short, selected: track.selected,
                default: !languageHasSelection && groupIndex === 0 && index === 0,
            })))));
    const subtitleTitle = subtitleLanguage === null ? t('SUBTITLES') : `${t('SUBTITLES')} · ${languageName(subtitleLanguage, portuguese)}`;
    const closeSubtitles = useCallback(() => {
        if (subtitleLanguage !== null) setSubtitleLanguage(null);
        else setMenu(null);
    }, [subtitleLanguage]);
    const onSubtitle = (id) => {
        if (typeof id === 'string' && id.startsWith('lang:')) {
            requestLanguage(id.slice(5));
            setSubtitleLanguage(id.slice(5));
            return;
        }
        if (id === 'languages') {
            setSubtitleLanguage(null);
            return;
        }
        manualTrack.current = id && id.startsWith('x:') ? id.slice(2) : null;
        const chosen = subtitleTracks.find(track => track.id === id);
        requestLanguage(chosen ? chosen.key : 'off');
        if (id === null) {
            video.setSubtitlesTrack(null);
            video.setExtraSubtitlesTrack(null);
            saveTitlePref(params.id, 'subtitles', 'off');
        } else if (id.startsWith('e:')) {
            video.setSubtitlesTrack(id.slice(2));
            const track = state.subtitlesTracks.find((item) => item.id === id.slice(2));
            if (track) saveTitlePref(params.id, 'subtitles', track.lang);
        } else {
            // Each subtitle comes timed: a delay set by hand for another one
            // would put this one off.
            if (id.slice(2) !== state.selectedExtraSubtitlesTrackId) video.setSubtitlesDelay(0);
            video.setExtraSubtitlesTrack(id.slice(2));
            const track = state.extraSubtitlesTracks.find((item) => item.id === id.slice(2));
            if (track) saveTitlePref(params.id, 'subtitles', track.lang);
        }
        pickedSubtitles.current = true;
        setMenu(null);
    };
    // Delay row (addon subtitles only: the player applies the delay to
    // those). Timing is automatic; this is only for a person who wants it.
    const delay = typeof state.extraSubtitlesDelay === 'number' ? state.extraSubtitlesDelay : 0;
    const formatDelay = (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${(Math.abs(value) / 1000).toFixed(1).replace('.', t('DECIMAL'))} s`;
    const aiWorking = aiSubtitles.status === 'queued' || aiSubtitles.status === 'running';
    const aiStatus = aiWorking ? (aiSubtitles.status === 'queued' || aiSubtitles.stage === 'queued' ? t('SUBTITLES_AI_QUEUED') : t(`SUBTITLES_AI_STAGE_${aiSubtitles.stage}`, { progress: aiSubtitles.progress }))
        : aiSubtitles.error ? (aiSubtitles.error.indexOf('SUBTITLES_') === 0 ? t(aiSubtitles.error) : t('SUBTITLES_AI_ERROR_FAILED'))
        : aiSubtitles.status === 'done' && !aiSubtitles.canGenerate ? t('SUBTITLES_AI_DONE')
        : '';
    const aiAction = aiSubtitles.available ?
        { id: 'ai', label: t('SUBTITLES_AI_BUTTON'), value: aiStatus, busy: aiWorking, onClick: aiSubtitles.canGenerate ? aiSubtitles.generate : undefined }
        : null;
    const subtitleActions = state.selectedExtraSubtitlesTrackId === null ? [aiAction].filter(Boolean) : [
        aiAction,
        { id: 'delay', label: t('SUBTITLES_DELAY'), value: formatDelay(delay), onClick: () => video.setSubtitlesDelay(0), onStep: (step) => video.setSubtitlesDelay(delay + step * 100) },
    ].filter(Boolean);
    // TV players often give tracks with no label and no language (an
    // untagged MKV on Tizen): name each by language, else "Áudio N",
    // number repeats, and keep the file's own label as the detail.
    const audioNames = state.audioTracks.map((track, index) => {
        const raw = String(track.label || '').trim();
        const key = trackLanguage({ lang: track.lang || raw, label: raw });
        const isLanguage = key !== UNKNOWN && /^[a-z]{2,3}(?:-[a-z0-9]{2,4})?$/.test(key);
        return { raw, name: isLanguage ? languageName(key, portuguese) : raw || `${t('AUDIO')} ${index + 1}` };
    });
    const audioOptions = state.audioTracks.map((track, index) => {
        const { raw, name } = audioNames[index];
        const same = audioNames.filter((item) => item.name === name);
        const label = same.length > 1 && !raw ? `${name} ${same.indexOf(audioNames[index]) + 1}` : name;
        const detail = raw && raw.toLowerCase() !== name.toLowerCase() ? raw : null;
        return { id: track.id, label, detail, selected: track.id === state.selectedAudioTrackId };
    });
    // Assistir juntos: start, join by code, invite, Sala de cinema, leave.
    const partyAvailable = watchParty.companionUrl !== null;
    const partyStatus = watchParty.status === 'on' ? t('PARTY_PEOPLE', { count: watchParty.members.length })
        : watchParty.status === 'error' ? t('WATCH_PARTY_UNAVAILABLE')
        : t('PARTY_CONNECTING');
    const partyOptions = partyRoom === null ?
        (partyAvailable ? [
            { id: 'start', label: t('QUICK_MENU_WATCH_PARTY_START') },
            { id: 'join', label: t('PARTY_JOIN') },
        ] : [{ id: 'none', label: t('WATCH_PARTY_NEEDS_COMPANION') }])
        : [
            { id: 'room', label: `${t('PARTY_INVITE_CODE')}: ${partyRoom}`, detail: partyStatus },
            { id: 'invite', label: t('PARTY_INVITE') },
            { id: 'theater', label: t('QUICK_MENU_PARTY_THEATER'), detail: partyTheater ? t('ON') : t('OFF') },
            theaterActive ? { id: 'emotes', label: t('PARTY_EMOTES') } : null,
            theaterActive ? { id: 'avatar', label: t('PARTY_AVATAR') } : null,
            { id: 'leave', label: t('PARTY_LEAVE') },
        ].filter(Boolean);
    const onPartyOption = (id) => {
        setMenu(null);
        if (id === 'start') {
            setRoom(roomCode());
            setPartyInviteOpen(true);
        } else if (id === 'join') {
            setJoinError(null);
            setJoinPromptOpen(true);
        } else if (id === 'room' || id === 'invite') {
            setPartyInviteOpen(true);
        } else if (id === 'theater') {
            const next = !partyTheater;
            setPartyTheater(next);
            try {
                window.localStorage.setItem(PARTY_THEATER_KEY, next ? '1' : '0');
            } catch (error) {
                // storage unavailable
            }
        } else if (id === 'emotes') {
            setEmoteWheelOpen(true);
        } else if (id === 'avatar') {
            setAvatarEditorOpen(true);
        } else if (id === 'leave') {
            setRoom(null);
        }
    };
    const onJoinCode = (code) => {
        const room = code.replace(/\s+/g, '').toUpperCase();
        if (!validRoom(room)) {
            setJoinError(t('PARTY_JOIN_INVALID'));
            return;
        }
        setJoinPromptOpen(false);
        setRoom(room);
    };
    // X-Ray: on pause with the controls up, who is on screen (faces, by the
    // companion service next to the streaming server).
    const xrayServer = server && server.selected ? server.selected.transportUrl : null;
    const xrayActive = state.paused === true && !state.buffering && stripTime === null && visible && !scrubbing && menu === null && !video.error && stream !== false && !theaterActive;
    // Animation: the selected subtitle names the characters; a Portuguese
    // audio shows the Brazilian voices.
    const xraySubtitle = state.extraSubtitlesTracks.find((track) => track.id === state.selectedExtraSubtitlesTrackId);
    const xrayAudio = state.audioTracks.find((track) => track.id === state.selectedAudioTrackId);
    const xrayStream = player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null;
    const xray = useXray({
        active: xrayActive,
        meta,
        videoId: params.videoId,
        mediaUrl: player && player.stream && player.stream.type === 'Ready' ? streamMediaUrl(player.stream.content, xrayServer) : null,
        timeMs: state.time,
        companionUrl: companionServiceUrl(xrayServer),
        onTv: tvDoes('xray', xrayServer),
        subtitlesContent: xraySubtitle?.content,
        subtitlesUrl: xraySubtitle && typeof xraySubtitle.url === 'string' ? xraySubtitle.url : null,
        dubbed: isDubbedAudio(xrayAudio ? xrayAudio.lang : null, xrayStream ? `${xrayStream.name || ''} ${xrayStream.title || xrayStream.description || ''}` : null),
    });
    const partyMeta = meta ? { type: meta.type, id: meta.id, videoId: params.videoId && params.videoId !== meta.id ? params.videoId : undefined } : null;
    // A-B repeat: back to A whenever playback passes B.
    const [abLoop, setAbLoop] = useState(AB_OFF);
    useEffect(() => {
        const target = abLoopTarget(abLoop, state.time);
        if (target !== null && pendingTime === null) video.setTime(target);
    }, [abLoop, state.time]);
    useEffect(() => setAbLoop(AB_OFF), [params.videoId]);
    // Frame by frame: pauses and moves one frame (24 fps when unknown).
    const frameStep = (direction) => {
        const time = timeRef.current;
        if (typeof time !== 'number') return;
        video.setPaused(true);
        const target = frameStepTarget(time, direction, state.fps);
        timeRef.current = target;
        video.setTime(target);
    };
    const speedActions = [
        { id: 'ab', label: t('AB_REPEAT'), value: abLabel(abLoop) || t('AB_SET_A'), onClick: () => setAbLoop((current) => markAB(current, timeRef.current)) },
        { id: 'frame', label: t('FRAME_STEP'), value: t('FRAME_STEP_HINT'), onStep: frameStep },
    ];
    // The colored keys' actions (Configurações › Controle remoto).
    colorKeyRef.current = (action) => {
        switch (action) {
            case 'subtitles': case 'audio': case 'speed': case 'tech':
                setMenu(action);
                return;
            case 'reactions':
                if (theaterRef.current) setEmoteWheelOpen(true);
                else show();
                return;
            case 'abRepeat':
                setAbLoop((current) => markAB(current, timeRef.current));
                show();
                return;
            case 'markIntro':
                if (skip.available) markIntro();
                show();
                return;
            case 'episodes':
                if (meta && meta.type === 'series' && meta.deepLinks && meta.deepLinks.metaDetailsVideos) go(meta.deepLinks.metaDetailsVideos);
                return;
            case 'next':
                if (nextHrefRef.current) window.location.replace(nextHrefRef.current);
                return;
            default:
                show();
        }
    };
    const speedOptions = PLAYBACK_SPEEDS.map((speed) => ({ id: String(speed), label: `${speed}x`, selected: (state.playbackSpeed ?? 1) === speed }));

    // Stremio Extensions: what plays, the controls and their buttons.
    useExtensionsBridge({
        time: state.time,
        duration: state.duration,
        paused: state.paused,
        ended: video.ended,
        meta,
        videoId: params.videoId,
        play: () => video.setPaused(false),
        pause: () => video.setPaused(true),
        seek: (ms) => video.setTime(ms),
        addExtraSubtitlesTracks: video.addExtraSubtitlesTracks,
    });
    const extensionButtons = useExtensionButtons();
    // Nothing came from the torrent (deadSource.js): what the player says of it
    // ("not supported") is not why, and with another source it need not wait.
    const [dead, setDead] = useState(null);
    const onDead = useCallback(() => setDead({ message: t('SOURCE_NO_DATA'), next: readAutoFallback() && loadSourceQueue(params.videoId).length > 0 }), [params.videoId]);
    const error = dead !== null && state.duration === null && (video.error || dead.next) ? dead : video.error ?? (stream === false ? { message: 'stream' } : null);

    // A source that fails hands over to the next one of the list it was
    // picked from (the core resumes at the same point: same video id),
    // unless the setting is off: then the error only stays on screen.
    const [fallback, setFallback] = useState(null);
    useEffect(() => {
        if (!error || !readAutoFallback()) return undefined;
        const next = takeNextSource(params.videoId);
        if (next === null) return undefined;
        setFallback(next);
        const timer = setTimeout(() => window.location.replace(next.href), 2500);
        return () => clearTimeout(timer);
    }, [error !== null]);
    const canTryNext = error !== null && fallback === null && loadSourceQueue(params.videoId).length > 0;
    const tryNext = useCallback(() => {
        const next = takeNextSource(params.videoId);
        if (next !== null) window.location.replace(next.href);
    }, [params.videoId]);

    return (
        <div className={classNames(styles.player, { [styles.theater]: theaterActive, [styles.raised]: visible && !theaterActive })}>
            <div ref={video.containerRef} className={styles.video} />
            {
                theaterActive ?
                    <PartyTheater
                        className={styles.theater_layer}
                        people={watchParty.people}
                        selfId={watchParty.selfId}
                        emotes={watchParty.emotes}
                        wheelOpen={emoteWheelOpen}
                        onWheelToggle={setEmoteWheelOpen}
                        onEmote={watchParty.sendEmote}
                        avatar={partyAvatar}
                        editorOpen={avatarEditorOpen}
                        onEditorToggle={setAvatarEditorOpen}
                        onAvatarSave={onAvatarSave}
                    />
                    :
                    null
            }
            {state.buffering || state.stream === null ? <div className={styles.buffering} /> : null}
            {(state.buffering || state.stream === null) && !error && !preparation ?
                <BufferingStatus stream={player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null} serverUrl={server && server.selected ? server.selected.transportUrl : null} starting={state.duration === null} onDead={onDead} />
                :
                null}
            <PreparationNotice status={preparation} t={t} />
            {
                error ?
                    <div className={styles.error} data-nav-scope={''}>
                        <div className={styles.error_title}>{t('PLAYER_ERROR')}</div>
                        <div className={styles.error_message}>{fallback ? t('SOURCE_FALLBACK').replace('{name}', fallback.name || '') : error.message ?? ''}</div>
                        <div data-nav={'player-error'} data-nav-autofocus={''}>
                            {canTryNext ? <Button label={t('SOURCE_TRY_NEXT')} isDefault={true} onClick={tryNext} /> : null}
                            <Button label={t('BACK')} isDefault={!canTryNext} onClick={() => window.history.back()} />
                        </div>
                    </div>
                    :
                    null
            }
            {
                offer && !error ?
                    <div className={classNames(styles.offer, { [styles.offer_raised]: visible })} data-nav={'player-offer'}>
                        <Button
                            className={styles.offer_button}
                            icon={offer.kind === 'skip' ? 'skip-forward' : 'next'}
                            label={offer.kind === 'skip' ? t(offer.target.type === 'recap' ? 'SKIP_RECAP' : 'SKIP_INTRO') : t('NEXT_EPISODE')}
                            onClick={takeOffer}
                            navKey={'offer'}
                        />
                    </div>
                    :
                    null
            }
            <XrayPanel scene={xray.scene} visible={xrayActive} voices={xray.voices} dubbed={xray.dubbed} />
            <div className={classNames(styles.controls, { [styles.hidden]: !visible || error })}>
                <div className={classNames(styles.titles, { [styles.titles_hidden]: stripTime !== null && frames.available })}>
                    <div className={styles.title}>{title}</div>
                    {subtitle ? <div className={styles.subtitle}>{subtitle}</div> : null}
                </div>
                <div className={styles.bar}>
                    <div className={classNames(styles.buttons, { [styles.titles_hidden]: stripTime !== null && frames.available })} data-nav={'player-top'} data-nav-autofocus={''}>
                        <Button variant={'round'} icon={state.paused === false ? 'pause' : 'play'} isDefault={true} onClick={togglePaused} navKey={'play'} />
                        {nextHref ? <Button variant={'round'} icon={'next'} onClick={() => window.location.replace(nextHref)} navKey={'next'} /> : null}
                    </div>
                    <SeekBar time={shownTime} duration={state.duration} seeking={pendingTime !== null} strip={stripTime !== null && frames.available ? { times: strip, frameAt: frames.frameAt, target: stripTime } : null} />
                    <div className={styles.buttons} data-nav={'player-bottom'}>
                        <Button variant={'chip'} icon={'subtitles'} label={t('SUBTITLES')} onClick={openMenu('subtitles')} navKey={'subtitles'} isDefault={true} />
                        <Button variant={'chip'} icon={'audio-tracks'} label={t('AUDIO')} onClick={openMenu('audio')} navKey={'audio'} disabled={audioOptions.length < 2} />
                        <Button variant={'chip'} icon={'speed'} label={t('SPEED')} onClick={openMenu('speed')} navKey={'speed'} />
                        {meta && meta.type === 'series' && meta.deepLinks?.metaDetailsVideos ? <Button variant={'chip'} icon={'episodes'} label={t('EPISODES')} onClick={() => go(meta.deepLinks.metaDetailsVideos)} navKey={'episodes'} /> : null}
                        {skip.available ? <Button variant={'chip'} icon={'clock'} label={introStart === null ? t('MARK_INTRO') : t('MARK_INTRO_END')} onClick={markIntro} navKey={'intro'} /> : null}
                        <Button variant={'chip'} icon={'person'} label={partyRoom === null ? t('QUICK_MENU_WATCH_PARTY') : `${partyRoom} · ${watchParty.status === 'on' ? watchParty.members.length : '…'}`} onClick={openMenu('party')} navKey={'party'} />
                        <Button variant={'chip'} icon={'more-horizontal'} label={t('DETAILS')} onClick={openMenu('tech')} navKey={'tech'} />
                        {extensionButtons.map((button) => <Button key={button.key} variant={'chip'} icon={'addons-outline'} label={button.label} onClick={() => extensionHost.clickButton(button.key)} navKey={`ext-${button.key}`} />)}
                        <div className={styles.spacer} />
                        {scrubbing ? <div className={styles.hint}>{t('SCRUB_HINT')}</div> : null}
                        <div className={styles.time}>
                            {formatTime(shownTime)} / {formatTime(state.duration)}
                            {meta && meta.type === 'tv' ? null : <EndTime className={styles.ends} remaining={state.duration - shownTime} speed={state.playbackSpeed ?? 1} />}
                        </div>
                    </div>
                </div>
            </div>
            <TrackMenu open={menu === 'subtitles'} title={subtitleTitle} page={subtitleLanguage || ''} options={subtitleOptions} onSelect={onSubtitle} onClose={closeSubtitles} actions={subtitleActions} />
            <TrackMenu open={menu === 'audio'} title={t('AUDIO')} options={audioOptions} onSelect={(id) => {
                video.setAudioTrack(id);
                const track = state.audioTracks.find((item) => item.id === id);
                if (track) saveTitlePref(params.id, 'audio', track.lang);
                setMenu(null);
            }} onClose={closeMenu} />
            <TechPanel
                open={menu === 'tech'}
                onClose={closeMenu}
                containerRef={video.containerRef}
                stream={player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null}
                serverUrl={server && server.selected ? server.selected.transportUrl : null}
                platform={videoPlatform()}
                state={state}
                addonName={player && player.selected && player.selected.streamRequest ? addonNameFor(player.selected.streamRequest.base) : null}
            />
            <TrackMenu open={menu === 'party'} title={t('QUICK_MENU_WATCH_PARTY')} options={partyOptions} onSelect={onPartyOption} onClose={closeMenu} />
            {
                partyRoom !== null && partyInviteOpen ?
                    <PartyInvite className={styles.party_invite} room={partyRoom} serviceUrl={watchParty.companionUrl ?? undefined} meta={partyMeta} onClose={() => setPartyInviteOpen(false)} />
                    :
                    null
            }
            <TextPrompt open={joinPromptOpen} title={t('PARTY_JOIN')} hint={t('PARTY_JOIN_HINT')} initial={''} error={joinError} onSubmit={onJoinCode} onCancel={() => setJoinPromptOpen(false)} />
            <TrackMenu open={menu === 'speed'} title={t('SPEED')} options={speedOptions} actions={speedActions} onSelect={(id) => { video.setPlaybackSpeed(Number(id)); setMenu(null); }} onClose={closeMenu} />
        </div>
    );
};

export default Player;
