// The top of a screen: the focused title's artwork behind, and its name (or
// logo), facts and synopsis. The artwork fades in once loaded and changes
// only after focus rests a moment, so scrolling a row stays smooth.
import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { imdbRating, genres as genresOf, logo as logoOf } from '../common/images';
import { canUseWorkerImages, useWorkerImage } from '../common/decoded';
import styles from './Hero.less';

const IMAGE_DELAY = 300;

// A layer scaled in a worker (see common/decoded.js): the TV would otherwise
// decode the backdrop again in the frame that shows it (~250 ms on the
// Samsung). It fades in once it is there; `onShown` lets the older one go.
const CanvasLayer = ({ url, onShown, onFailed }) => {
    const { canvas, shown, failed } = useWorkerImage(url, { anchorTop: true });
    useEffect(() => {
        if (shown) onShown();
    }, [shown]);
    useEffect(() => {
        if (failed) onFailed();
    }, [failed]);
    return <canvas ref={canvas} className={classNames(styles.layer, { [styles.waiting]: !shown })} />;
};

const Backdrop = ({ url }) => {
    // [{ url, key, shown, plain }]: the one on screen, and the next one while it loads.
    const [layers, setLayers] = useState([]);
    const timer = useRef(null);
    useEffect(() => {
        clearTimeout(timer.current);
        // A title without artwork clears the last one instead of showing it
        // under the new title's name.
        if (!url) {
            timer.current = setTimeout(() => setLayers([]), IMAGE_DELAY);
            return () => clearTimeout(timer.current);
        }
        timer.current = setTimeout(() => {
            setLayers((current) => {
                if (current.some((layer) => layer.url === url)) return current;
                const onScreen = current.filter((layer) => layer.shown).slice(-1);
                return onScreen.concat({ url, key: `${Date.now()}`, shown: !canUseWorkerImages, plain: !canUseWorkerImages });
            });
        }, IMAGE_DELAY);
        return () => clearTimeout(timer.current);
    }, [url]);
    const onShown = (key) => setLayers((current) => current.filter((layer) => layer.key === key).map((layer) => ({ ...layer, shown: true })));
    const onFailed = (key) => setLayers((current) => current.map((layer) => layer.key === key ? { ...layer, shown: true, plain: true } : layer));
    return (
        <div className={styles.backdrop}>
            {
                layers.map((layer) => layer.plain ?
                    <div key={layer.key} className={styles.layer} style={{ backgroundImage: `url("${layer.url}")` }} />
                    :
                    <CanvasLayer key={layer.key} url={layer.url} onShown={() => onShown(layer.key)} onFailed={() => onFailed(layer.key)} />)
            }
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
                    <img className={styles.logo} src={logoOf(item.logo)} alt={item.name} onError={() => setLogoFailed(true)} />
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
