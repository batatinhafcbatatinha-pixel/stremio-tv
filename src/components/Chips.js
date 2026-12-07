// A row of choices (seasons, addons). Focusing a chip selects it after a
// short rest, so running along the row does not reload anything.
import React, { useLayoutEffect, useRef } from 'react';
import classNames from 'classnames';
import styles from './Chips.less';

const Chips = ({ id, options, selected, onSelect, delay = 350, className }) => {
    const ref = useRef(null);
    const timer = useRef(null);
    const onSelectRef = useRef(onSelect);
    onSelectRef.current = onSelect;
    useLayoutEffect(() => {
        const element = ref.current;
        const onFocus = (event) => {
            const value = event.target.getAttribute('data-value');
            clearTimeout(timer.current);
            timer.current = setTimeout(() => onSelectRef.current(value), delay);
        };
        element.addEventListener('navfocus', onFocus);
        return () => {
            clearTimeout(timer.current);
            element.removeEventListener('navfocus', onFocus);
        };
    }, [delay]);
    return (
        <div ref={ref} className={classNames(styles.chips, className)} data-nav={id} data-nav-throttle={'150'}>
            <div className={styles.track} data-nav-scroll={'x'}>
                {options.map((option) => (
                    <div
                        key={option.value}
                        className={classNames(styles.chip, { [styles.selected]: option.value === selected })}
                        data-nav-item={''}
                        data-nav-key={option.value}
                        data-nav-default={option.value === selected ? '' : undefined}
                        data-value={option.value}
                        onClick={() => onSelectRef.current(option.value)}
                    >
                        {option.label}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default Chips;
