// A title: a series shows its seasons and episodes; an episode or a movie
// shows its sources. One core model (meta_details) for both.
import React, { useEffect, useMemo } from 'react';
import useModelState from '../core/useModelState';
import Episodes from './Episodes';
import Sources from './Sources';
import Hero from '../components/Hero';
import { core } from '../core/core';
import { firstPlayable, channelAddon, directStreams, playerHref } from '../common/channels';
import Button from '../components/Button';
import MoreLikeThis from '../components/MoreLikeThis';
import { t } from '../common/i18n';
import styles from './Detail.less';

// 'cdnnet:Canal%209%20HD%20DK' -> 'Canal 9 HD DK'
const nameFromId = (id) => {
    const last = String(id).split(':').pop();
    try {
        return decodeURIComponent(last);
    } catch (error) {
        return last;
    }
};

const Detail = ({ params, query = {} }) => {
    const autoplay = query.autoplay === '1';
    const { type, id, videoId } = params;
    const action = useMemo(() => ({
        action: 'Load',
        args: {
            model: 'MetaDetails',
            args: {
                metaPath: { resource: 'meta', type, id, extra: [] },
                streamPath: videoId ? { resource: 'stream', type, id: videoId, extra: [] } : null,
                guessStream: true,
            },
        },
    }), [type, id, videoId]);
    const details = useModelState({ model: 'meta_details', action, deps: ['streaming_server'] });
    const content = details?.metaItem?.content;
    const failed = content && content.type === 'Err';
    // No meta from the addons: the sources still open, under a bare title.
    const meta = content && content.type === 'Ready' ? content.content : failed && videoId ? { id, type, name: nameFromId(id) } : null;
    const hasEpisodes = meta !== null && (type === 'series' || (Array.isArray(meta.videos) && meta.videos.length > 1));

    // A movie has no episodes: straight to its sources.
    useEffect(() => {
        if (meta !== null && !videoId && !hasEpisodes) {
            const video = meta.behaviorHints?.defaultVideoId ?? (meta.videos?.[0]?.id) ?? id;
            window.location.replace(`#/detail/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${encodeURIComponent(video)}${autoplay ? '?autoplay=1' : ''}`);
        }
    }, [meta, videoId, hasEpisodes]);

    // A live channel (?autoplay=1): the first source the player opens, at once.
    const groups = details?.streams;
    useEffect(() => {
        if (!autoplay || !videoId) return;
        const stream = firstPlayable(groups);
        if (stream) {
            window.location.replace(stream.deepLinks.player);
            return undefined;
        }
        // Nothing yet: if every addon answered (or none was asked), the addon
        // that listed the channel is asked directly.
        const addon = channelAddon(videoId);
        const settled = !Array.isArray(groups) || groups.every((group) => !group.content || group.content.type !== 'Loading');
        if (!addon || !settled) return undefined;
        let cancelled = false;
        const timer = setTimeout(() => {
            directStreams(addon, type, videoId)
                .then((streams) => (streams.length > 0 ? core.transport.encodeStream(streams[0]) : null))
                .then((encoded) => {
                    if (!cancelled && typeof encoded === 'string') window.location.replace(playerHref(encoded, addon, type, videoId));
                })
                .catch(() => null);
        }, 1500);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [autoplay, videoId, groups]);

    if (meta === null && failed) {
        return (
            <div className={styles.detail}>
                <div className={styles.failed} data-nav={'detail-failed'} data-nav-autofocus={''}>
                    <div className={styles.failedTitle}>{t('DETAIL_FAILED')}</div>
                    <Button label={t('BACK')} isDefault={true} onClick={() => window.history.back()} />
                </div>
            </div>
        );
    }
    if (meta === null) {
        return (
            <div className={styles.detail}>
                <Hero item={null} />
                <div className={styles.loading} />
            </div>
        );
    }
    return (
        <div className={styles.detail}>
            {/* The screen fills the view; similar titles wait below it (↓). */}
            <div className={styles.scroll} data-nav-scroll={'y'} data-nav-scroll-top={''} data-nav-scroll-clamp={''}>
                <div className={styles.screen}>
                    {
                        videoId ?
                            <Sources meta={meta} videoId={videoId} groups={details.streams ?? []} libraryItem={details.libraryItem} />
                            :
                            hasEpisodes ? <Episodes meta={meta} libraryItem={details.libraryItem} /> : null
                    }
                </div>
                {meta.type === 'movie' || meta.type === 'series' ? <MoreLikeThis id={id} type={meta.type} /> : null}
            </div>
        </div>
    );
};

export default Detail;
