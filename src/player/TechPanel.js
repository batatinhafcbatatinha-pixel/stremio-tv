// Technical panel: what is playing and how (resolution, codecs, buffer,
// dropped frames, torrent speed). Refreshed every second while open.
import React, { useEffect, useState } from 'react';
import Overlay from '../components/Overlay';
import { t } from '../common/i18n';
import { resolutionName, bytes, speed, bufferedAhead, container, codecName } from './techInfo';
import styles from './TechPanel.less';

const PLAYERS = { Tizen: 'Samsung AVPlay', webOS: 'LG webOS', web: 'HTML5' };

const streamSource = (stream) => {
    const streaming = stream && stream.deepLinks && stream.deepLinks.externalPlayer ? stream.deepLinks.externalPlayer.streaming : null;
    return typeof streaming === 'string' ? streaming : stream && typeof stream.url === 'string' ? stream.url : null;
};

// The codecs of the file's tracks, from the streaming server (works without ffmpeg).
const useTracks = (open, stream, serverUrl) => {
    const [tracks, setTracks] = useState(null);
    const source = streamSource(stream);
    useEffect(() => {
        if (!open || tracks !== null || !source || !serverUrl) return undefined;
        let cancelled = false;
        fetch(`${serverUrl.replace(/\/+$/, '')}/tracks/${encodeURIComponent(source)}`)
            .then((response) => (response.ok ? response.json() : []))
            .then((list) => {
                if (!cancelled) setTracks(Array.isArray(list) ? list : []);
            })
            .catch(() => !cancelled && setTracks([]));
        return () => {
            cancelled = true;
        };
    }, [open, source, serverUrl]);
    return tracks || [];
};

const useTick = (open) => {
    const [, setTick] = useState(0);
    useEffect(() => {
        if (!open) return undefined;
        const timer = setInterval(() => setTick((value) => value + 1), 1000);
        return () => clearInterval(timer);
    }, [open]);
};

export const useTorrentStats = (open, stream, serverUrl) => {
    const [stats, setStats] = useState(null);
    const torrent = stream && typeof stream.infoHash === 'string' ? `${stream.infoHash.toLowerCase()}/${typeof stream.fileIdx === 'number' ? stream.fileIdx : -1}` : null;
    useEffect(() => {
        if (!open || !torrent || !serverUrl) return undefined;
        let cancelled = false;
        const load = () => fetch(`${serverUrl.replace(/\/+$/, '')}/${torrent}/stats.json`)
            .then((response) => (response.ok ? response.json() : null))
            .then((value) => !cancelled && setStats(value))
            .catch(() => null);
        load();
        const timer = setInterval(load, 2000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [open, torrent, serverUrl]);
    return torrent ? stats : null;
};

const Section = ({ title, rows }) => {
    const shown = rows.filter((row) => row[1] !== null && row[1] !== undefined && row[1] !== '');
    if (shown.length === 0) return null;
    return (
        <div className={styles.section}>
            <div className={styles.heading}>{title}</div>
            {shown.map(([label, value]) => (
                <div key={label} className={styles.row} data-nav-item={''} data-nav-anchor={''}>
                    <span className={styles.label}>{label}</span>
                    <span className={styles.value}>{value}</span>
                </div>
            ))}
        </div>
    );
};

const TechPanel = ({ open, onClose, containerRef, stream, serverUrl, platform, state, addonName }) => {
    useTick(open);
    const tracks = useTracks(open, stream, serverUrl);
    const torrent = useTorrentStats(open, stream, serverUrl);
    if (!open) return <Overlay open={false} onClose={onClose} side={true} />;

    const element = containerRef.current ? containerRef.current.querySelector('video') : null;
    const quality = element && typeof element.getVideoPlaybackQuality === 'function' ? element.getVideoPlaybackQuality() : null;
    const dropped = quality ? quality.droppedVideoFrames : element && typeof element.webkitDroppedFrameCount === 'number' ? element.webkitDroppedFrameCount : null;
    const decoded = quality ? quality.totalVideoFrames : element && typeof element.webkitDecodedFrameCount === 'number' ? element.webkitDecodedFrameCount : null;
    const ahead = element ? bufferedAhead(element.buffered, element.currentTime) : null;
    const videoTrack = tracks.find((track) => track.type === 'video');
    const audio = state.audioTracks.find((track) => track.id === state.selectedAudioTrackId);
    const audioTrack = tracks.filter((track) => track.type === 'audio').find((track) => audio && track.lang === audio.lang) || tracks.find((track) => track.type === 'audio');
    const hints = stream && stream.behaviorHints ? stream.behaviorHints : {};

    return (
        <Overlay open={true} onClose={onClose} side={true}>
            <div className={styles.title}>{t('TECH_DETAILS')}</div>
            <div className={styles.viewport} data-nav={'tech-panel'} data-nav-autofocus={''}>
                <div className={styles.list} data-nav-scroll={'y'} data-nav-scroll-clamp={''}>
                    <Section title={t('TECH_VIDEO')} rows={[
                        [t('TECH_RESOLUTION'), element ? resolutionName(element.videoWidth, element.videoHeight) : null],
                        [t('TECH_CODEC'), videoTrack ? codecName(videoTrack.codec) : null],
                        [t('TECH_DROPPED'), dropped !== null && decoded ? `${dropped} / ${decoded}` : null],
                    ]} />
                    <Section title={t('AUDIO')} rows={[
                        [t('TECH_CODEC'), audioTrack ? codecName(audioTrack.codec) : null],
                        [t('TECH_LANGUAGE'), audio ? audio.label || audio.lang : audioTrack ? audioTrack.lang : null],
                        [t('TECH_TRACKS'), state.audioTracks.length > 0 ? String(state.audioTracks.length) : null],
                    ]} />
                    <Section title={t('TECH_PLAYBACK')} rows={[
                        [t('TECH_PLAYER'), PLAYERS[platform] || platform],
                        [t('TECH_BUFFER'), ahead !== null ? `${Math.round(ahead)} s` : null],
                        [t('SPEED'), typeof state.playbackSpeed === 'number' ? `${state.playbackSpeed}×` : null],
                        [t('SUBTITLES'), String(state.subtitlesTracks.length + state.extraSubtitlesTracks.length)],
                    ]} />
                    <Section title={t('TECH_SOURCE')} rows={[
                        [t('TECH_ADDON'), addonName],
                        [t('TECH_FILE'), hints.filename || null],
                        [t('TECH_CONTAINER'), container(hints.filename)],
                        [t('TECH_SIZE'), hints.videoSize ? bytes(hints.videoSize) : null],
                        [t('TECH_DOWNLOAD'), torrent ? speed(torrent.downloadSpeed) : null],
                        [t('TECH_PEERS'), torrent && typeof torrent.peers === 'number' ? String(torrent.peers) : null],
                        [t('TECH_SERVER'), serverUrl],
                    ]} />
                </div>
            </div>
        </Overlay>
    );
};

export default TechPanel;
