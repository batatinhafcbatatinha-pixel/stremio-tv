// A seasonal theme's decoration, behind the screens. It stands still, as in
// the web app, so it costs nothing per frame.
import React from 'react';
import classNames from 'classnames';
import seasonalArt from './seasonalArt';
import { SMALL_TV } from '../common/smallTv';
import styles from './SeasonalScene.less';

const SeasonalScene = ({ id, route, className }) => {
    const art = seasonalArt(id);
    return (
        <div className={classNames(styles.seasonal, className)}>
            {/* The page-sized texture and the big drawing stay out of the 1 GB TVs. */}
            {SMALL_TV ? null : <div className={styles.texture} style={{ backgroundImage: `url("${art.texture}")` }} />}
            <img className={styles.lights} src={art.lights} alt={''} />
            <img className={classNames(styles.lights, styles.right)} src={art.lights} alt={''} />
            {route === 'settings' && !SMALL_TV ? <img className={styles.scene} src={art.scene} alt={''} /> : null}
        </div>
    );
};

export default SeasonalScene;
