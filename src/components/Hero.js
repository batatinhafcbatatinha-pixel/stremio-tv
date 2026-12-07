// The top of a screen: the focused title's artwork behind, and its name (or
// logo), facts and synopsis. The artwork fades in once loaded and changes
// only after focus rests a moment, so scrolling a row stays smooth.
import React, { useEffect, useRef, useState } from 'react';
import { imdbRating, genres as genresOf } from '../common/images';
import styles from './Hero.less';

const IMAGE_DELAY = 180;

const Backdrop = ({ url }) => {
    const [layers, setLayers] = useState([]); // [{ url, shown }]
    const timer = useRef(null);
    useEffect(() => {
        clearTimeout(timer.current);
        if (!url) return undefined;
        timer.current = setTimeout(() => {
            const image = new Image();
            image.onload = () => setLayers((current) => current.filter((layer) => layer.url !== url).slice(-1).concat({ url, key: Date.now() }));
            image.src = url;
        }, IMAGE_DELAY);
        return () => clearTimeout(timer.current);
    }, [url]);
    return (
        <div className={styles.backdrop}>
            {layers.map((layer) => <div key={layer.key} className={styles.layer} style={{ backgroundImage: `url("${layer.url}")` }} />)}
            <div className={styles.shade} />
        </div>
    );
};

export const HeroText = ({ item, kicker }) => {
    const [logoFailed, setLogoFailed] = useState(false);
    useEffect(() => setLogoFailed(false), [item?.logo]);
    if (!item) return null;
    const facts = [
        item.releaseInfo,
        item.runtime,
        imdbRating(item) ? `IMDb ${imdbRating(item)}` : null,
    ].filter(Boolean);
    const genres = genresOf(item).slice(0, 3);
    return (
        <div className={styles.text}>
            {kicker ? <div className={styles.kicker}>{kicker}</div> : null}
            {
                item.logo && !logoFailed ?
                    <img className={styles.logo} src={item.logo} alt={item.name} onError={() => setLogoFailed(true)} />
                    :
                    <h1 className={styles.name}>{item.name}</h1>
            }
            {facts.length > 0 || genres.length > 0 ? <div className={styles.facts}>{facts.concat(genres).join('  ·  ')}</div> : null}
            {item.description ? <p className={styles.description}>{item.description}</p> : null}
        </div>
    );
};

const Hero = ({ item, background, kicker, className }) => (
    <div className={[styles.hero, className].filter(Boolean).join(' ')}>
        <Backdrop url={background ?? item?.background ?? null} />
        <HeroText item={item} kicker={kicker} />
    </div>
);

export { Backdrop };
export default Hero;
