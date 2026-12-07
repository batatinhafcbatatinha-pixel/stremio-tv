// A title: a series shows its seasons and episodes; an episode or a movie
// shows its sources. One core model (meta_details) for both.
import React, { useEffect, useMemo } from 'react';
import useModelState from '../core/useModelState';
import Episodes from './Episodes';
import Sources from './Sources';
import Hero from '../components/Hero';
import styles from './Detail.less';

const Detail = ({ params }) => {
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
    const meta = content && content.type === 'Ready' ? content.content : null;
    const hasEpisodes = meta !== null && (type === 'series' || (Array.isArray(meta.videos) && meta.videos.length > 1));

    // A movie has no episodes: straight to its sources.
    useEffect(() => {
        if (meta !== null && !videoId && !hasEpisodes) {
            const video = meta.behaviorHints?.defaultVideoId ?? (meta.videos?.[0]?.id) ?? id;
            window.location.replace(`#/detail/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${encodeURIComponent(video)}`);
        }
    }, [meta, videoId, hasEpisodes]);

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
            {
                videoId ?
                    <Sources meta={meta} videoId={videoId} groups={details.streams ?? []} />
                    :
                    hasEpisodes ? <Episodes meta={meta} libraryItem={details.libraryItem} /> : null
            }
        </div>
    );
};

export default Detail;
