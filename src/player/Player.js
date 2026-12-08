// The player. Controls in the official TV layout: play/pause and next on
// top, the time bar, then subtitles, audio, speed and episodes below.
// With the controls hidden, left/right seek at once and OK pauses; Back
// hides the controls, then leaves.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import navigation from '../nav/navigation';
import useVideo from './useVideo';
import SeekBar from './SeekBar';
import { formatTime } from './formatTime';
import TrackMenu from './TrackMenu';
import TechPanel from './TechPanel';
import useSkipSegments from './useSkipSegments';
import useSubtitleSync, { AUDIO } from './useSubtitleSync';
import { titlePrefs, saveTitlePref, bestTrack } from '../common/trackPrefs';
import useSeekFrames from './useSeekFrames';
import { stripTimes, backgroundTimes, BACKGROUND_STEP } from './seekFrames';
import { neighbourHref } from '../common/channels';
import { offerAt } from './skipSegments';
import Button from '../components/Button';
import { go } from '../router';
import { t } from '../common/i18n';
import { platformName, videoPlatform } from '../common/platform';
import styles from './Player.less';

const HIDE_AFTER = 5000;
const SYNC_EVERY = 5000;
const SEEK_COMMIT = 700;
const STRIP_FOR = HIDE_AFTER;

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

// Bigger jumps the longer a direction is held.
const seekStep = (repeats) => (repeats < 4 ? 10000 : repeats < 10 ? 30000 : 60000);


const languageMatches = (lang, wanted) => {
    if (typeof lang !== 'string' || typeof wanted !== 'string') return false;
    const a = lang.toLowerCase();
    const b = wanted.toLowerCase();
    const pt = /^(pt|por|pob|pt-br|ptbr)/;
    return a === b || (pt.test(a) && pt.test(b));
};

const Player = ({ params }) => {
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
    const addonNameFor = (base) => {
        const addon = (ctx?.profile?.addons ?? []).find((item) => item.transportUrl === base);
        return addon ? addon.manifest.name : null;
    };
    const video = useVideo();
    const state = video.state;

    // Load the video once the core has the stream and the server is known.
    const loadedFor = useRef(null);
    useEffect(() => {
        if (!player || !player.stream || player.stream.type !== 'Ready' || server === null) return;
        const key = JSON.stringify(player.selected?.stream ?? null);
        if (loadedFor.current === key) return;
        loadedFor.current = key;
        const library = player.libraryItem;
        const sameVideo = library && library.state && library.state.video_id === params.videoId;
        const resumeAt = sameVideo && library.state.timeOffset > 0 && (!library.state.duration || library.state.timeOffset < library.state.duration * 0.95) ? library.state.timeOffset : 0;
        video.load({
            stream: { ...player.stream.content, subtitles: [] },
            autoplay: true,
            time: resumeAt,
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

    // Addon subtitles, once the video is loaded.
    const addedSubtitles = useRef(null);
    useEffect(() => {
        if (state.stream === null || !player || !Array.isArray(player.subtitles) || player.subtitles.length === 0) return;
        const key = player.subtitles.map((track) => track.id).join(',');
        if (addedSubtitles.current === key) return;
        addedSubtitles.current = key;
        video.addExtraSubtitlesTracks(player.subtitles.map((track) => ({
            id: track.id,
            url: track.url,
            lang: track.lang,
            label: track.label ?? track.lang,
            origin: track.origin ?? 'ADDON',
            exclusive: true,
            embedded: false,
        })));
    }, [state.stream, player?.subtitles]);

    // The account's subtitle language, chosen once per video.
    const pickedSubtitles = useRef(false);
    useEffect(() => {
        if (pickedSubtitles.current || state.stream === null) return;
        const remembered = titlePrefs(params.id).subtitles;
        if (remembered === 'off') {
            pickedSubtitles.current = true;
            return;
        }
        const wanted = remembered || settings.subtitlesLanguage;
        if (!wanted) return;
        const embedded = bestTrack(state.subtitlesTracks, wanted);
        const extra = bestTrack(state.extraSubtitlesTracks, wanted);
        if (embedded) {
            pickedSubtitles.current = true;
            video.setSubtitlesTrack(embedded.id);
        } else if (extra) {
            pickedSubtitles.current = true;
            video.setExtraSubtitlesTrack(extra.id);
        }
    }, [state.stream, state.subtitlesTracks, state.extraSubtitlesTracks, settings.subtitlesLanguage]);

    // Progress to the core (library, continue watching).
    const lastSync = useRef(0);
    useEffect(() => {
        if (typeof state.time !== 'number' || Date.now() - lastSync.current < SYNC_EVERY) return;
        lastSync.current = Date.now();
        core.dispatch({ action: 'Player', args: { action: 'TimeChanged', args: { time: Math.round(state.time), duration: Math.round(state.duration ?? 0), device: platformName() } } }, 'player');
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
    const skip = useSkipSegments(params.videoId, state.duration);
    const sync = useSubtitleSync({
        stream: player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null,
        serverUrl: server && server.selected ? server.selected.transportUrl : null,
        durationMs: state.duration,
        tracks: state.extraSubtitlesTracks,
        selectedId: state.selectedExtraSubtitlesTrackId,
        addTracks: video.addExtraSubtitlesTracks,
        selectTrack: video.setExtraSubtitlesTrack,
        setDelay: video.setSubtitlesDelay,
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

    // Seeking: the position moves at once on screen and the player seeks
    // when the presses stop.
    const [pendingTime, setPendingTime] = useState(null);
    const seekTimer = useRef(null);
    const repeats = useRef(0);
    const lastSeekKey = useRef(0);
    const timeRef = useRef(state.time);
    timeRef.current = state.time;
    const durationRef = useRef(state.duration);
    durationRef.current = state.duration;
    const pendingRef = useRef(null);
    // The scene strip stays a moment after the seek: frames take a while.
    const [stripTime, setStripTime] = useState(null);
    const stripTimer = useRef(null);
    useEffect(() => () => clearTimeout(stripTimer.current), []);
    const commitSeek = useCallback(() => {
        clearTimeout(seekTimer.current);
        if (pendingRef.current !== null) {
            video.setTime(pendingRef.current);
            core.dispatch({ action: 'Player', args: { action: 'Seek', args: { time: Math.round(pendingRef.current), duration: Math.round(durationRef.current ?? 0), device: platformName() } } }, 'player');
        }
        pendingRef.current = null;
        setPendingTime(null);
        repeats.current = 0;
    }, []);
    const seekBy = useCallback((direction) => {
        const now = Date.now();
        repeats.current = now - lastSeekKey.current < 400 ? repeats.current + 1 : 0;
        lastSeekKey.current = now;
        const base = pendingRef.current ?? timeRef.current ?? 0;
        const duration = durationRef.current ?? Infinity;
        const next = Math.max(0, Math.min(duration - 1000, base + direction * seekStep(repeats.current)));
        pendingRef.current = next;
        setPendingTime(next);
        setStripTime(next);
        clearTimeout(stripTimer.current);
        stripTimer.current = setTimeout(() => setStripTime(null), STRIP_FOR);
        clearTimeout(seekTimer.current);
        seekTimer.current = setTimeout(commitSeek, SEEK_COMMIT);
    }, [commitSeek]);
    useEffect(() => () => clearTimeout(seekTimer.current), []);

    // Scene strip while seeking (when the streaming server can cut frames).
    const seekStepShown = seekStep(repeats.current);
    const strip = stripTime !== null ? stripTimes(stripTime, seekStepShown, state.duration) : [];
    const minute = typeof state.time === 'number' ? Math.floor(state.time / BACKGROUND_STEP) : 0;
    // Not for torrents: every frame makes the server fetch pieces elsewhere.
    const isTorrent = Boolean(player && player.stream && player.stream.content && player.stream.content.infoHash);
    const background = useMemo(() => (isTorrent ? [] : backgroundTimes(minute * BACKGROUND_STEP, state.duration)), [isTorrent, minute, state.duration]);
    const frames = useSeekFrames(
        player && player.stream && player.stream.type === 'Ready' ? player.stream.content : null,
        server && server.selected ? server.selected.transportUrl : null,
        [strip[1], strip[2], strip[0]].concat(background),
    );

    const togglePaused = useCallback(() => {
        if (typeof pausedRef.current === 'boolean') video.setPaused(!pausedRef.current);
    }, []);

    // Remote keys before navigation.
    const visibleRef = useRef(visible);
    visibleRef.current = visible;
    const metaRef = useRef(null);
    const menuRef = useRef(menu);
    menuRef.current = menu;
    useEffect(() => navigation.intercept((key) => {
        if (menuRef.current !== null) return false;
        switch (key) {
            case 'play': video.setPaused(false); show(); return true;
            case 'pause': video.setPaused(true); show(); return true;
            case 'playPause': togglePaused(); show(); return true;
            case 'rewind': seekBy(-1); show(); return true;
            case 'forward': seekBy(1); show(); return true;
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
            case 'red': setMenu('subtitles'); return true;
            case 'green': setMenu('audio'); return true;
            case 'blue': setMenu('tech'); return true;
            case 'yellow':
            case 'info': show(); return true;
            default: break;
        }
        // 0-9: jump to 0-90% of the video.
        if (key.indexOf('digit') === 0 && durationRef.current > 0) {
            const time = (Number(key.slice(5)) / 10) * durationRef.current;
            pendingRef.current = time;
            setPendingTime(time);
            setStripTime(time);
            clearTimeout(stripTimer.current);
            stripTimer.current = setTimeout(() => setStripTime(null), STRIP_FOR);
            commitSeek();
            show();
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
        if (key === 'enter' && current && current.hasAttribute('data-seek-bar')) {
            commitSeek();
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

    const subtitleOptions = [{ id: null, label: t('OFF'), selected: state.selectedSubtitlesTrackId === null && state.selectedExtraSubtitlesTrackId === null }]
        .concat(state.subtitlesTracks.map((track) => ({ id: `e:${track.id}`, label: track.label || track.lang, detail: track.lang, selected: track.id === state.selectedSubtitlesTrackId })))
        .concat(state.extraSubtitlesTracks.map((track) => ({ id: `x:${track.id}`, label: track.label || track.lang, detail: track.origin, selected: track.id === state.selectedExtraSubtitlesTrackId })));
    const onSubtitle = (id) => {
        if (id === null) {
            video.setSubtitlesTrack(null);
            video.setExtraSubtitlesTrack(null);
            saveTitlePref(params.id, 'subtitles', 'off');
        } else if (id.startsWith('e:')) {
            video.setSubtitlesTrack(id.slice(2));
            const track = state.subtitlesTracks.find((item) => item.id === id.slice(2));
            if (track) saveTitlePref(params.id, 'subtitles', track.lang);
        } else {
            video.setExtraSubtitlesTrack(id.slice(2));
            const track = state.extraSubtitlesTracks.find((item) => item.id === id.slice(2));
            if (track) saveTitlePref(params.id, 'subtitles', track.lang);
        }
        pickedSubtitles.current = true;
        setMenu(null);
    };
    // Sync and delay rows of the subtitles menu (addon subtitles only: the
    // player applies the delay to those).
    const delay = typeof state.extraSubtitlesDelay === 'number' ? state.extraSubtitlesDelay : 0;
    const formatDelay = (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${(Math.abs(value) / 1000).toFixed(1).replace('.', t('DECIMAL'))} s`;
    const syncStatus = sync.status === 'running' ? `${sync.progress}%`
        : sync.result && sync.result.error ? t(sync.result.error === 'SYNC_UNSURE' ? 'SYNC_UNSURE' : 'SYNC_FAILED')
        : sync.result && sync.result.kind === 'rewritten' ? t('SYNC_REWRITTEN')
        : sync.result && sync.result.kind === 'delay' ? formatDelay(sync.result.delay)
        : sync.result && sync.result.kind === 'unchanged' ? t('SYNC_UNCHANGED')
        : '';
    const subtitleActions = state.selectedExtraSubtitlesTrackId === null ? [] : [
        sync.available ? { id: 'sync', label: t('SYNC_AUTO'), value: syncStatus, busy: sync.status === 'running', onClick: sync.run } : null,
        sync.available ? { id: 'reference', label: t('SYNC_REFERENCE'), value: sync.reference === AUDIO ? t('SYNC_AUDIO') : sync.referenceLabel, onClick: sync.cycleReference } : null,
        { id: 'delay', label: t('SUBTITLES_DELAY'), value: formatDelay(delay), onClick: () => video.setSubtitlesDelay(0), onStep: (step) => video.setSubtitlesDelay(delay + step * 100) },
    ].filter(Boolean);
    const audioOptions = state.audioTracks.map((track) => ({ id: track.id, label: track.label || track.lang, detail: track.lang, selected: track.id === state.selectedAudioTrackId }));
    const speedOptions = SPEEDS.map((speed) => ({ id: String(speed), label: `${speed}x`, selected: (state.playbackSpeed ?? 1) === speed }));

    const error = video.error ?? (stream === false ? { message: 'stream' } : null);

    return (
        <div className={styles.player}>
            <div ref={video.containerRef} className={styles.video} />
            {state.buffering || state.stream === null ? <div className={styles.buffering} /> : null}
            {
                error ?
                    <div className={styles.error} data-nav-scope={''}>
                        <div className={styles.error_title}>{t('PLAYER_ERROR')}</div>
                        <div className={styles.error_message}>{error.message ?? ''}</div>
                        <div data-nav={'player-error'} data-nav-autofocus={''}>
                            <Button label={t('BACK')} isDefault={true} onClick={() => window.history.back()} />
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
            <div className={classNames(styles.controls, { [styles.hidden]: !visible || error })}>
                <div className={classNames(styles.titles, { [styles.titles_hidden]: stripTime !== null && frames.available })}>
                    <div className={styles.title}>{title}</div>
                    {subtitle ? <div className={styles.subtitle}>{subtitle}</div> : null}
                </div>
                <div className={styles.bar}>
                    <div className={styles.buttons} data-nav={'player-top'} data-nav-autofocus={''}>
                        <Button variant={'round'} icon={state.paused === false ? 'pause' : 'play'} isDefault={true} onClick={togglePaused} navKey={'play'} />
                        {nextHref ? <Button variant={'round'} icon={'next'} onClick={() => window.location.replace(nextHref)} navKey={'next'} /> : null}
                    </div>
                    <SeekBar time={shownTime} duration={state.duration} seeking={pendingTime !== null} strip={stripTime !== null && visible && frames.available ? { times: strip, frameAt: frames.frameAt } : null} />
                    <div className={styles.buttons} data-nav={'player-bottom'}>
                        <Button variant={'chip'} icon={'subtitles'} label={t('SUBTITLES')} onClick={openMenu('subtitles')} navKey={'subtitles'} isDefault={true} />
                        <Button variant={'chip'} icon={'audio-tracks'} label={t('AUDIO')} onClick={openMenu('audio')} navKey={'audio'} disabled={audioOptions.length < 2} />
                        <Button variant={'chip'} icon={'speed'} label={t('SPEED')} onClick={openMenu('speed')} navKey={'speed'} />
                        {meta && meta.type === 'series' && meta.deepLinks?.metaDetailsVideos ? <Button variant={'chip'} icon={'episodes'} label={t('EPISODES')} onClick={() => go(meta.deepLinks.metaDetailsVideos)} navKey={'episodes'} /> : null}
                        {skip.available ? <Button variant={'chip'} icon={'clock'} label={introStart === null ? t('MARK_INTRO') : t('MARK_INTRO_END')} onClick={markIntro} navKey={'intro'} /> : null}
                        <Button variant={'chip'} icon={'more-horizontal'} label={t('DETAILS')} onClick={openMenu('tech')} navKey={'tech'} />
                        <div className={styles.spacer} />
                        <div className={styles.time}>{formatTime(shownTime)} / {formatTime(state.duration)}</div>
                    </div>
                </div>
            </div>
            <TrackMenu open={menu === 'subtitles'} title={t('SUBTITLES')} options={subtitleOptions} onSelect={onSubtitle} onClose={closeMenu} actions={subtitleActions} />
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
            <TrackMenu open={menu === 'speed'} title={t('SPEED')} options={speedOptions} onSelect={(id) => { video.setPlaybackSpeed(Number(id)); setMenu(null); }} onClose={closeMenu} />
        </div>
    );
};

export default Player;
