// Posters in rows that wrap, for a catalog or the library. Posters are added
// as focus goes down; near the end, `onEnd` asks for the next page.
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Poster from './Poster';
import { itemKeys } from '../common/itemKeys';
import { gridWindow, measureGrid, slotOf } from '../common/gridWindow';
import { SMALL_TV } from '../common/smallTv';
import useRested from '../common/useRested';
import styles from './Grid.less';

const INITIAL = 28;
const AHEAD = 28;
// Pictures kept: the rows around the focused one (each picture is a canvas,
// a layer of its own on the LG; see Row.js).
const ROWS_BEHIND = 1;
const ROWS_AHEAD = 2;
const GUESSED_COLUMNS = 8;

const Grid = ({ id, items, onOpen, onFocusItem, onEnd, autofocus = true }) => {
    const ref = useRef(null);
    const [count, setCount] = useState(INITIAL);
    const [focus, setFocus] = useState(0);
    const [{ columns, rowHeight }, setSize] = useState({ columns: GUESSED_COLUMNS, rowHeight: 0 });
    const measured = useRef(false);
    const itemsRef = useRef(items);
    itemsRef.current = items;
    const onEndRef = useRef(onEnd);
    onEndRef.current = onEnd;
    const onFocusRef = useRef(onFocusItem);
    onFocusRef.current = onFocusItem;

    useLayoutEffect(() => {
        const element = ref.current;
        const onFocus = (event) => {
            const index = Number(event.target.getAttribute('data-index'));
            if (Number.isNaN(index)) return;
            setCount((current) => Math.max(current, index + AHEAD));
            setFocus(index);
            // Measured once (again while there is a single row): it reads the layout.
            if (!measured.current) {
                const size = measureGrid(Array.prototype.map.call(element.children, (child) => child.offsetTop));
                if (size) {
                    measured.current = size.rowHeight > 0;
                    setSize(size);
                }
            }
            if (onFocusRef.current) onFocusRef.current(itemsRef.current[index], index);
            if (onEndRef.current && index >= itemsRef.current.length - AHEAD / 2) onEndRef.current();
        };
        element.addEventListener('navfocus', onFocus);
        return () => element.removeEventListener('navfocus', onFocus);
    }, []);

    const onClick = useCallback((event) => {
        const index = Number(event.currentTarget.getAttribute('data-index'));
        if (onOpen && itemsRef.current[index]) onOpen(itemsRef.current[index]);
    }, [onOpen]);

    const keys = useMemo(() => itemKeys(items), [items]);
    const row = Math.floor(useRested(focus) / columns);
    const firstImage = (row - ROWS_BEHIND) * columns;
    const lastImage = (row + ROWS_AHEAD + 1) * columns - 1;
    const windowed = SMALL_TV && rowHeight > 0;
    const kept = gridWindow({ focus, count: Math.min(count, items.length), columns, rowHeight: windowed ? rowHeight : 0 });
    return (
        <div ref={ref} className={styles.grid} data-nav={id} data-nav-throttle={'150'} data-nav-autofocus={autofocus ? '' : undefined}>
            {kept.above > 0 ? <div style={{ flex: 'none', width: '100%', height: kept.above, margin: 0 }} /> : null}
            {items.slice(kept.first, kept.end).map((item, offset) => {
                const index = kept.first + offset;
                return <Poster key={SMALL_TV ? (windowed ? slotOf(index, columns) : index) : keys[index]} index={index} item={item} shape={'poster'} showImage={index >= firstImage && index <= lastImage} onClick={onClick} />;
            })}
        </div>
    );
};

export default React.memo(Grid);
