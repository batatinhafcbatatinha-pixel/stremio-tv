// A title in a row: only its artwork. The text about it is in the hero.
import React from 'react';
import classNames from 'classnames';
import Icon from './Icon';
import { canUseWorkerImages, useWorkerImage } from '../common/decoded';
import styles from './Poster.less';

// The artwork scaled in a worker and shown in a canvas (see common/decoded.js);
// a plain <img> where that is not available or failed.
const Artwork = ({ url }) => {
    const { canvas, shown, failed } = useWorkerImage(url);
    if (failed) return <img className={styles.image} src={url} alt={''} decoding={'async'} draggable={false} />;
    return <canvas ref={canvas} className={classNames(styles.image, { [styles.loading]: !shown })} width={1} height={1} />;
};

const Poster = ({ index, item, shape, showImage, onClick }) => (
    <div
        className={classNames(styles.poster, styles[shape] ?? styles.poster_shape)}
        data-nav-item={''}
        data-nav-key={item.id}
        data-index={index}
        onClick={onClick}
    >
        {
            showImage && item.poster ?
                canUseWorkerImages ?
                    <Artwork url={item.poster} />
                    :
                    <img className={styles.image} src={item.poster} alt={''} decoding={'async'} draggable={false} />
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
