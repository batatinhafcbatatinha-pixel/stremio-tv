// Seasons and episodes of a series: the episode in focus on top, the
// season chips, one row of episodes. Enter opens its sources.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Chips from '../components/Chips';
import Card from '../components/Card';
import { Backdrop, HeroText } from '../components/Hero';
import { go } from '../router';
import { t } from '../common/i18n';
import styles from './Episodes.less';

const IMAGES_AHEAD = 8;
// Only the cards up to a little past the focus are in the page (an anime can
// have a thousand episodes in one season).
const CARDS_AHEAD = 16;
const seasonById = new Map();

const seasonLabel = (season) => (season === 0 ? t('SPECIALS') : `${t('SEASON')} ${season}`);

const Episodes = ({ meta, libraryItem }) => {
    const videos = Array.isArray(meta.videos) ? meta.videos : [];
    const seasons = useMemo(() => {
        const set = Array.from(new Set(videos.map((video) => (typeof video.season === 'number' ? video.season : 0))));
        return set.filter((season) => season !== 0).sort((a, b) => a - b).concat(set.includes(0) ? [0] : []);
    }, [videos]);
    const lastWatched = libraryItem?.state?.video_id ?? null;
    const [season, setSeason] = useState(() => {
        if (seasonById.has(meta.id)) return seasonById.get(meta.id);
        const watched = videos.find((video) => video.id === lastWatched);
        return watched && typeof watched.season === 'number' ? watched.season : (seasons[0] ?? 0);
    });
    useEffect(() => {
        seasonById.set(meta.id, season);
    }, [meta.id, season]);

    const episodes = useMemo(() => videos
        .filter((video) => (typeof video.season === 'number' ? video.season : 0) === season)
        .sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0)), [videos, season]);
    const [focusedIndex, setFocusedIndex] = useState(0);
    const [deepest, setDeepest] = useState(0);
    const rowRef = useRef(null);
    const episodesRef = useRef(episodes);
    episodesRef.current = episodes;

    useLayoutEffect(() => {
        const element = rowRef.current;
        const onFocus = (event) => {
            const index = Number(event.target.getAttribute('data-index'));
            if (Number.isNaN(index)) return;
            setFocusedIndex(index);
            setDeepest((current) => Math.max(current, index));
        };
        element.addEventListener('navfocus', onFocus);
        return () => element.removeEventListener('navfocus', onFocus);
    }, []);

    const onOpen = useCallback((event) => {
        const video = episodesRef.current[Number(event.currentTarget.getAttribute('data-index'))];
        if (video?.deepLinks?.metaDetailsStreams) go(video.deepLinks.metaDetailsStreams);
    }, []);

    const focusedVideo = episodes[focusedIndex] ?? episodes[0] ?? null;
    const defaultIndex = Math.max(0, episodes.findIndex((video) => video.id === lastWatched));
    const defaultId = episodes[defaultIndex]?.id;
    const shown = Math.max(deepest, defaultIndex) + CARDS_AHEAD;
    const kicker = focusedVideo ? `${seasonLabel(season)}  ·  ${t('EPISODE_SHORT')} ${focusedVideo.episode ?? ''}${focusedVideo.title ? `  ·  ${focusedVideo.title}` : ''}` : null;
    const heroItem = { ...meta, description: focusedVideo?.overview || meta.description };

    return (
        <div className={styles.episodes}>
            <Backdrop url={meta.background} />
            <div className={styles.top}>
                <HeroText item={heroItem} kicker={kicker} />
            </div>
            {
                seasons.length > 1 ?
                    <Chips id={'seasons'} options={seasons.map((value) => ({ value: String(value), label: seasonLabel(value) }))} selected={String(season)} onSelect={(value) => setSeason(Number(value))} delay={450} />
                    :
                    null
            }
            <div ref={rowRef} className={styles.row} data-nav={'episodes'} data-nav-autofocus={''} data-nav-throttle={'160'}>
                <div className={styles.track} data-nav-scroll={'x'}>
                    {episodes.slice(0, shown).map((video, index) => (
                        <Card
                            key={video.id}
                            index={index}
                            navKey={video.id}
                            image={index <= focusedIndex + IMAGES_AHEAD ? (video.thumbnail ?? null) : null}
                            badge={`${t('EPISODE_SHORT')} ${video.episode ?? index + 1}`}
                            title={video.title}
                            lines={video.upcoming ? [t('UPCOMING')] : []}
                            progress={video.watched ? 1 : (typeof video.progress === 'number' ? video.progress / 100 : null)}
                            dim={video.upcoming}
                            isDefault={video.id === defaultId}
                            onClick={onOpen}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
};

export default Episodes;
