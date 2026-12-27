// A wide card (an episode, a source) in a row.
import React from 'react';
import classNames from 'classnames';
import AudioFlags from './AudioFlags';
import styles from './Card.less';

const Card = ({ index, navKey, image, badge, flags, title, lines, tags, progress, dim, isDefault, onClick, wide }) => (
    <div
        className={classNames(styles.card, { [styles.dim]: dim, [styles.wide]: wide, [styles.text_only]: !image })}
        data-nav-item={''}
        data-nav-key={navKey}
        data-nav-default={isDefault ? '' : undefined}
        data-index={index}
        onClick={onClick}
    >
        {image ? <div className={styles.image} style={{ backgroundImage: `url("${image}")` }} /> : null}
        <div className={styles.body}>
            {badge ? <div className={styles.badge}>{badge}</div> : null}
            {title ? <div className={styles.title}>{title}</div> : null}
            {(lines ?? []).filter(Boolean).map((line, i) => <div key={i} className={styles.line}>{line}</div>)}
        </div>
        {flags && flags.length > 0 ? <AudioFlags languages={flags} /> : null}
        {tags && tags.length > 0 ?
            <div className={styles.tags}>
                {tags.map((tag, i) => <span key={i} className={classNames(styles.tag, styles[`tag_${tag.kind}`])}>{tag.label}</span>)}
            </div>
            :
            null}
        {typeof progress === 'number' && progress > 0 ? <div className={styles.progress}><div style={{ width: `${Math.min(100, progress * 100)}%` }} /></div> : null}
    </div>
);

export default React.memo(Card);
