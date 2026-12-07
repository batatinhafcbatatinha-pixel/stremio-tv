// The sources of a movie or an episode: chips per addon, one row of
// sources. Enter plays.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import Chips from '../components/Chips';
import Card from '../components/Card';
import Button from '../components/Button';
import { Backdrop, HeroText } from '../components/Hero';
import { go } from '../router';
import { t } from '../common/i18n';
import styles from './Sources.less';

const ALL = 'all';

const lines = (stream) => (stream.description ?? stream.title ?? '').split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 3);

const Sources = ({ meta, videoId, groups }) => {
    const [addon, setAddon] = useState(ALL);
    const ready = groups.filter((group) => group.content?.type === 'Ready' && group.content.content.length > 0);
    const loading = groups.some((group) => group.content?.type === 'Loading');
    const streams = useMemo(() => ready
        .filter((group) => addon === ALL || group.addon.transportUrl === addon)
        .flatMap((group) => group.content.content.map((stream) => ({ stream, addonName: group.addon.manifest.name }))), [ready, addon]);
    const streamsRef = useRef(streams);
    streamsRef.current = streams;

    const onOpen = useCallback((event) => {
        const entry = streamsRef.current[Number(event.currentTarget.getAttribute('data-index'))];
        if (entry?.stream?.deepLinks?.player) go(entry.stream.deepLinks.player);
    }, []);

    const video = Array.isArray(meta.videos) ? meta.videos.find((candidate) => candidate.id === videoId) : null;
    const kicker = video && typeof video.season === 'number' ?
        `${t('SEASON')} ${video.season}  ·  ${t('EPISODE_SHORT')} ${video.episode ?? ''}${video.title ? `  ·  ${video.title}` : ''}`
        :
        null;
    const heroItem = { ...meta, description: video?.overview || meta.description };
    const chips = [{ value: ALL, label: t('ALL') }].concat(ready.map((group) => ({ value: group.addon.transportUrl, label: `${group.addon.manifest.name}  ${group.content.content.length}` })));
    const lastUsed = streams.findIndex((entry) => entry.stream.lastUsed === true);

    return (
        <div className={styles.sources}>
            <Backdrop url={video?.thumbnail && !meta.background ? video.thumbnail : meta.background} />
            <div className={styles.top}>
                <HeroText item={heroItem} kicker={kicker} />
            </div>
            {ready.length > 1 ? <Chips id={'addons'} options={chips} selected={addon} onSelect={setAddon} delay={300} /> : null}
            {
                streams.length > 0 ?
                    <div className={styles.row} data-nav={'sources'} data-nav-autofocus={''} data-nav-throttle={'160'}>
                        <div className={styles.track} data-nav-scroll={'x'}>
                            {streams.map((entry, index) => (
                                <Card
                                    key={`${entry.addonName}-${index}`}
                                    index={index}
                                    navKey={`${entry.addonName}-${entry.stream.infoHash ?? entry.stream.url ?? index}-${entry.stream.fileIdx ?? ''}`}
                                    badge={entry.addonName}
                                    title={(entry.stream.name ?? '').replace(/\n/g, ' ')}
                                    lines={lines(entry.stream)}
                                    isDefault={index === (lastUsed === -1 ? 0 : lastUsed)}
                                    wide={true}
                                    onClick={onOpen}
                                />
                            ))}
                        </div>
                    </div>
                    :
                    loading ?
                        <div className={styles.status}>{t('LOADING_SOURCES')}</div>
                        :
                        <div className={styles.empty} data-nav={'sources-empty'} data-nav-autofocus={''}>
                            <div className={styles.status}>{t('NO_SOURCES')}</div>
                            <Button label={t('BACK')} isDefault={true} onClick={() => window.history.back()} />
                        </div>
            }
            {streams.length > 0 && loading ? <div className={styles.more}>{t('LOADING_SOURCES')}</div> : null}
        </div>
    );
};

export default Sources;
