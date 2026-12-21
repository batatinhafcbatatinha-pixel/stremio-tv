// The top of a screen: the focused title's artwork behind, and its name (or
// logo), facts and synopsis. The artwork fades in once loaded and changes
// only after focus rests a moment, so scrolling a row stays smooth.
import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { imdbRating, genres as genresOf, logo as logoOf, background as backgroundOf } from '../common/images';
import { canUseWorkerImages, useWorkerImage } from '../common/decoded';
import styles from './Hero.less';

// Long enough for a ↑↓ to the next row to pass without fetching, decoding
// and compositing a backdrop (most of a row change's cost on the Samsung).
const IMAGE_DELAY = 500;

// Drawn at 0.8x of the ~1380 px box (~1100 px, close to TMDB's 1280 source):
// at 0.6x the Samsung showed it visibly softer (faces, textures; round 3),
// still two thirds of the full-size pixels to scale, keep and composite.
const SCALE = 0.8;

// The fades that a CSS mask gave (bottom, then left), baked into the canvas
// once: a mask is applied again on every frame the TV composites the page.
const fadeEdges = (context, width, height) => {
    context.globalCompositeOperation = 'destination-in';
    const up = context.createLinearGradient(0, height, 0, 0);
    up.addColorStop(0, 'rgba(0, 0, 0, 0)');
    up.addColorStop(0.45, '#000');
    context.fillStyle = up;
    context.fillRect(0, 0, width, height);
    const right = context.createLinearGradient(0, 0, width, 0);
    right.addColorStop(0, 'rgba(0, 0, 0, 0)');
    right.addColorStop(0.3, 'rgba(0, 0, 0, 0.4)');
    right.addColorStop(0.7, '#000');
    context.fillStyle = right;
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = 'source-over';
};

// A layer scaled in a worker (see common/decoded.js): the TV would otherwise
// decode the backdrop again in the frame that shows it (~250 ms on the
// Samsung). It appears at once when ready (no fade: an opacity animation
// over the whole box costs frames); `onShown` lets the older one go.
const CanvasLayer = ({ url, onShown, onFailed }) => {
    const { canvas, shown, failed } = useWorkerImage(url, { anchorTop: true, scale: SCALE, finish: fadeEdges, priority: 1 });
    useEffect(() => {
        if (shown) onShown();
    }, [shown]);
    useEffect(() => {
        if (failed) onFailed();
    }, [failed]);
    return <canvas ref={canvas} className={classNames(styles.layer, styles.baked, { [styles.waiting]: !shown })} />;
};

const Backdrop = ({ url: original }) => {
    const url = backgroundOf(original);
    // [{ url, key, shown, plain }]: the one on screen, and the next one while it loads.
    const [layers, setLayers] = useState([]);
    const timer = useRef(null);
    const empty = useRef(true);
    empty.current = layers.length === 0;
    useEffect(() => {
        clearTimeout(timer.current);
        // A title without artwork clears the last one instead of showing it
        // under the new title's name.
        if (!url) {
            timer.current = setTimeout(() => setLayers([]), IMAGE_DELAY);
            return () => clearTimeout(timer.current);
        }
        // The first backdrop of a screen is not waited for.
        timer.current = setTimeout(() => {
            setLayers((current) => {
                if (current.some((layer) => layer.url === url)) return current;
                const onScreen = current.filter((layer) => layer.shown).slice(-1);
                return onScreen.concat({ url, key: `${Date.now()}`, shown: !canUseWorkerImages, plain: !canUseWorkerImages });
            });
        }, empty.current ? 0 : IMAGE_DELAY);
        return () => clearTimeout(timer.current);
    }, [url]);
    const onShown = (key) => setLayers((current) => current.filter((layer) => layer.key === key).map((layer) => ({ ...layer, shown: true })));
    const onFailed = (key) => setLayers((current) => current.map((layer) => layer.key === key ? { ...layer, shown: true, plain: true } : layer));
    return (
        <div className={styles.backdrop}>
            {
                layers.map((layer) => layer.plain ?
                    <div key={layer.key} className={styles.plain}>
                        <div className={styles.layer} style={{ backgroundImage: `url("${layer.url}")` }} />
                    </div>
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
