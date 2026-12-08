// Below a title (its sources or episodes): "More like this" (never what was
// already watched) and, for a movie, more from its director, as in the web
// fork's details page. Loaded a moment after the screen opens so the screen
// itself is not slowed down; reached with ↓.
import React, { useEffect, useState } from 'react';
import Row from './Row';
import { go } from '../router';
import { poster } from '../common/images';
import { t } from '../common/i18n';
import { similarTo, moreFromDirector } from '../common/tasteProfile';
import styles from './MoreLikeThis.less';

const DELAY_MS = 1200;

const withPoster = (item) => ({ ...item, poster: poster(item.poster) });
const open = (item) => {
    if (item && item.deepLinks && item.deepLinks.metaDetailsVideos) go(item.deepLinks.metaDetailsVideos);
};

const MoreLikeThis = ({ id, type }) => {
    const [similar, setSimilar] = useState([]);
    const [director, setDirector] = useState({ director: null, items: [] });
    useEffect(() => {
        setSimilar([]);
        setDirector({ director: null, items: [] });
        let cancelled = false;
        const timer = setTimeout(() => {
            similarTo({ id, type }).then((items) => !cancelled && setSimilar(items.map(withPoster))).catch(() => null);
            if (type === 'movie') {
                moreFromDirector({ id, type })
                    .then((result) => !cancelled && setDirector({ director: result.director, items: result.items.map(withPoster) }))
                    .catch(() => null);
            }
        }, DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [id, type]);

    if (similar.length === 0 && director.items.length === 0) return null;
    return (
        <div className={styles.more}>
            {similar.length > 0 ? <Row id={'more-like-this'} rowIndex={0} title={t('MORE_LIKE_THIS')} items={similar} near={true} onOpen={open} /> : null}
            {director.items.length > 0 ? <Row id={'more-from-director'} rowIndex={1} title={t('MORE_FROM_DIRECTOR', { name: director.director })} items={director.items} near={true} onOpen={open} /> : null}
        </div>
    );
};

export default MoreLikeThis;
