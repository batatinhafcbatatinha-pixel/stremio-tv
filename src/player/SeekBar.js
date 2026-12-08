// The time bar: one focusable item; left/right on it seek (see Player).
import React from 'react';
import classNames from 'classnames';
import SeekStrip from './SeekStrip';
import styles from './SeekBar.less';

const SeekBar = ({ time, duration, seeking, strip }) => {
    const ratio = typeof time === 'number' && typeof duration === 'number' && duration > 0 ? Math.max(0, Math.min(1, time / duration)) : 0;
    return (
        <div className={styles.area} data-nav={'player-seek'}>
            <div className={classNames(styles.bar, { [styles.seeking]: seeking })} data-nav-item={''} data-seek-bar={''} data-nav-key={'seek'}>
                <div className={styles.track}>
                    <div className={styles.done} style={{ transform: `scaleX(${ratio})` }} />
                </div>
                <div className={styles.thumb} style={{ left: `${ratio * 100}%` }} />
                {strip ? <SeekStrip times={strip.times} frameAt={strip.frameAt} target={strip.target} /> : null}
            </div>
        </div>
    );
};

export default SeekBar;
