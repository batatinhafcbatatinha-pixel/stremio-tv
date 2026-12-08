// Scenes around the seek target while choosing it with the remote, Netflix
// style (same as the web fork's TV strip): one row edge to edge above the
// bar, the target in the middle of the screen with a white frame, two before
// and two after at the same size, darkened, the outer ones cut by the screen
// edges. Each arrow slides the row one scene over. No times on the scenes:
// the bar says where the jump goes.
import React, { useEffect, useRef } from 'react';
import classNames from 'classnames';
import styles from './SeekStrip.less';

// Scenes in screen order, as steps from the target.
export const STRIP_OFFSETS = [-2, -1, 0, 1, 2];
const SLIDE_TIME = 180;

const SeekStrip = ({ times, frameAt, target }) => {
    const ref = useRef(null);
    const previous = useRef(target);
    useEffect(() => {
        const before = previous.current;
        previous.current = target;
        const element = ref.current;
        if (element === null || before === target || before === null || typeof element.animate !== 'function') return;
        const scenes = element.children;
        const distance = scenes.length > 3 ? scenes[3].offsetLeft - scenes[2].offsetLeft : 0;
        const from = target > before ? distance : -distance;
        element.animate([
            { transform: `translateX(calc(-50% + ${from}px))` },
            { transform: 'translateX(-50%)' },
        ], { duration: SLIDE_TIME, easing: 'ease-out' });
    }, [target]);
    return (
        <div ref={ref} className={styles.strip}>
            {times.map((time, index) => {
                const src = time === null ? null : frameAt(time);
                return (
                    <div key={index} className={classNames(styles.scene, { [styles.current]: index === 2, [styles.empty]: time === null })}>
                        {src ? <img className={styles.image} src={src} alt={''} /> : null}
                    </div>
                );
            })}
        </div>
    );
};

export default SeekStrip;
