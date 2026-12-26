// One horizontal row of posters. Only the posters up to a little past the
// focused one exist in the page; the row grows as focus moves right. Only
// the ones around the focus keep their picture: each picture is a canvas,
// and on the LG every canvas is a layer of its own that the TV composites
// on every frame (105 of them on the home after a few rows: 0.3-1 s per key).
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Poster from './Poster';
import { itemKeys } from '../common/itemKeys';
import { firstPicture } from '../common/rowPictures';
import { SMALL_TV } from '../common/smallTv';
import styles from './Row.less';

const AHEAD = 10;
const INITIAL = 12;
// Pictures kept after the focused poster (before it: common/rowPictures.js).
const IMAGES_AHEAD = SMALL_TV ? 8 : 10;

// enterAtStart: the row is entered on its first poster, not on the one in line
// with where focus comes from (search results under a centred field).
// warm: the home's first row, whose first posters are fetched at the next
// start before the core is up.
const Row = ({ id, rowIndex, title, items, near, isDefault, enterAtStart, warm, onFocusItem, onOpen }) => {
    const ref = useRef(null);
    const [count, setCount] = useState(INITIAL);
    const [focus, setFocus] = useState(0);
    const itemsRef = useRef(items);
    itemsRef.current = items;

    useLayoutEffect(() => {
        const element = ref.current;
        const onFocus = (event) => {
            const index = Number(event.target.getAttribute('data-index'));
            if (Number.isNaN(index)) return;
            setCount((current) => Math.max(current, index + AHEAD));
            setFocus(index);
            if (onFocusItem) onFocusItem(itemsRef.current[index], index, rowIndex);
        };
        element.addEventListener('navfocus', onFocus);
        return () => element.removeEventListener('navfocus', onFocus);
    }, [onFocusItem, rowIndex]);

    const onClick = useCallback((event) => {
        const index = Number(event.currentTarget.getAttribute('data-index'));
        if (onOpen && itemsRef.current[index]) onOpen(itemsRef.current[index]);
    }, [onOpen]);

    const keys = useMemo(() => itemKeys(items), [items]);
    const shape = items[0]?.posterShape ?? 'poster';
    return (
        <section ref={ref} className={styles.row} data-nav-anchor={''} data-nav={id} data-nav-throttle={'180'} data-nav-autofocus={isDefault ? '' : undefined}>
            <h2 className={styles.title}>{title}</h2>
            <div className={styles.viewport}>
                <div className={styles.track} data-nav-scroll={'x'} data-nav-scroll-clamp={''}>
                    {items.slice(0, count).map((item, index) => (
                        <Poster key={keys[index]} index={index} item={item} shape={shape} showImage={near && index >= firstPicture(focus, items.length) && index <= focus + IMAGES_AHEAD} isEntry={enterAtStart && index === 0} warm={warm} onClick={onClick} />
                    ))}
                </div>
            </div>
        </section>
    );
};

export default React.memo(Row);
