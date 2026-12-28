// A title in a row: only its artwork. The text about it is in the hero.
import React, { useState } from 'react';
import classNames from 'classnames';
import Icon from './Icon';
import DrawnImage from './DrawnImage';
import { SMALL_TV } from '../common/smallTv';
import { canUseWorkerImages, useWorkerImage } from '../common/decoded';
import styles from './Poster.less';

// The artwork scaled in a worker and shown in a canvas (see common/decoded.js);
// a plain <img> where that is not available or failed.
const Artwork = ({ url, name, rememberAt }) => {
    const { canvas, shown, failed } = useWorkerImage(url, { rememberAt });
    if (failed) return <PlainImage url={url} name={name} />;
    return <canvas ref={canvas} className={classNames(styles.image, { [styles.loading]: !shown })} width={1} height={1} />;
};

// The same without the worker, which the 2018 LG cannot use.
const Drawn = ({ url, name }) => <DrawnImage url={url} className={styles.image} waiting={styles.loading} fallback={<div className={styles.placeholder}>{name}</div>} />;

// An <img>; the title's name instead when the address is dead.
const PlainImage = ({ url, name }) => {
    const [broken, setBroken] = useState(false);
    if (broken) return <div className={styles.placeholder}>{name}</div>;
    return <img className={styles.image} src={url} alt={''} decoding={'async'} draggable={false} onError={() => setBroken(true)} />;
};

// warm: one of the home's first posters, fetched at the next start before the
// core is up (see warmImages in common/decoded.js).
const Poster = ({ index, item, shape, showImage, isEntry, warm, onClick }) => (
    <div
        className={classNames(styles.poster, styles[shape] ?? styles.poster_shape)}
        data-nav-item={''}
        data-nav-key={item.id}
        data-index={index}
        data-nav-default={isEntry ? '' : undefined}
        onClick={onClick}
    >
        {
            showImage && item.poster ?
                canUseWorkerImages ?
                    <Artwork url={item.poster} name={item.name} rememberAt={warm ? index : null} />
                    :
                    SMALL_TV ?
                        <Drawn key={item.poster} url={item.poster} name={item.name} />
                        :
                        <PlainImage key={item.poster} url={item.poster} name={item.name} />
                :
                <div className={styles.placeholder}>{item.name}</div>
        }
        {
            typeof item.progress === 'number' && item.progress > 0 ?
                <div className={styles.progress}><div className={styles.done} style={{ width: `${Math.min(100, item.progress * 100)}%` }} /></div>
                :
                null
        }
        {item.watched ? <Icon name={'checkmark'} className={styles.watched} /> : null}
    </div>
);

export default React.memo(Poster);
