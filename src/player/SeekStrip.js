// Scenes around the seek target while seeking with the remote: the one a step
// before, the target (larger, with its time) and the one a step after.
// Centred on the target, but kept inside the bar.
import React, { useLayoutEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { formatTime } from './formatTime';
import styles from './SeekStrip.less';

const Frame = ({ src, time, current }) => (
    <div className={classNames(styles.frame, { [styles.current]: current, [styles.empty]: time === null })}>
        {src ? <img className={styles.image} src={src} alt={''} /> : null}
        {current && time !== null ? <div className={styles.time}>{formatTime(time)}</div> : null}
    </div>
);

const SeekStrip = ({ times, frameAt, ratio }) => {
    const ref = useRef(null);
    const current = times[1] === null ? null : frameAt(times[1]);
    const [left, setLeft] = useState(null);
    useLayoutEffect(() => {
        const strip = ref.current;
        if (!strip || !strip.parentElement) return;
        const width = strip.parentElement.clientWidth;
        const half = strip.offsetWidth / 2;
        setLeft(Math.max(half, Math.min(width - half, ratio * width)));
    });
    return (
        <div ref={ref} className={styles.strip} style={{ left: left === null ? `${ratio * 100}%` : `${left}px` }}>
            {times.map((time, index) => {
                const src = time === null ? null : frameAt(time);
                // A side scene with the same picture as the target says nothing.
                const shown = index !== 1 && src !== null && src === current ? null : src;
                return <Frame key={index} src={shown} time={time} current={index === 1} />;
            })}
        </div>
    );
};

export default SeekStrip;
