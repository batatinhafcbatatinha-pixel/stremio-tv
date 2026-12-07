// Posters in rows that wrap, for a catalog or the library. Posters are added
// as focus goes down; near the end, `onEnd` asks for the next page.
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import Poster from './Poster';
import styles from './Grid.less';

const INITIAL = 28;
const AHEAD = 28;

const Grid = ({ id, items, onOpen, onFocusItem, onEnd, autofocus = true }) => {
    const ref = useRef(null);
    const [count, setCount] = useState(INITIAL);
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

    return (
        <div ref={ref} className={styles.grid} data-nav={id} data-nav-throttle={'150'} data-nav-autofocus={autofocus ? '' : undefined}>
            {items.slice(0, count).map((item, index) => (
                <Poster key={`${item.id}-${index}`} index={index} item={item} shape={'poster'} showImage={true} onClick={onClick} />
            ))}
        </div>
    );
};

export default React.memo(Grid);
