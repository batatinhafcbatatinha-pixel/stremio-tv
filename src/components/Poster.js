// A title in a row: only its artwork. The text about it is in the hero.
import React from 'react';
import classNames from 'classnames';
import Icon from './Icon';
import styles from './Poster.less';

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
                <div className={styles.image} style={{ backgroundImage: `url("${item.poster}")` }} />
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
