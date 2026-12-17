// A list of choices sliding in from the right (a filter, a setting). The
// current one has focus when it opens; OK picks, Back closes. `preview`, when
// given, draws the focused choice beside the panel as focus moves.
import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import Overlay from './Overlay';
import Icon from './Icon';
import styles from './Picker.less';

const Picker = ({ open, title, options, selected, onSelect, onClose, preview }) => {
    const viewport = useRef(null);
    const [focused, setFocused] = useState(selected);
    useEffect(() => setFocused(selected), [open, selected]);
    useEffect(() => {
        const element = viewport.current;
        if (!preview || !element) return undefined;
        const onFocus = (event) => {
            const key = event.target.getAttribute('data-nav-key');
            const option = (options ?? []).find((candidate) => String(candidate.value) === key);
            if (option) setFocused(option.value);
        };
        element.addEventListener('navfocus', onFocus);
        return () => element.removeEventListener('navfocus', onFocus);
    }, [open, options, preview]);
    return (
        <Overlay open={open} onClose={onClose} side={true}>
            <div className={styles.title}>{title}</div>
            {/* Large, over the dimmed screen left of the panel. */}
            {preview && open ? <div className={styles.preview}>{preview(focused)}</div> : null}
            <div ref={viewport} className={styles.viewport} data-nav={'picker'} data-nav-autofocus={''} data-nav-throttle={'110'}>
                <div className={styles.list} data-nav-scroll={'y'} data-nav-scroll-margin={'12'}>
                    {(options ?? []).map((option) => {
                        const isSelected = option.value === selected;
                        return (
                            <div
                                key={String(option.value)}
                                className={classNames(styles.option, { [styles.selected]: isSelected })}
                                data-nav-item={''}
                                data-nav-key={String(option.value)}
                                data-nav-default={isSelected ? '' : undefined}
                                onClick={() => {
                                    onClose();
                                    if (!isSelected) onSelect(option.value, option);
                                }}
                            >
                                <span className={styles.label}>{option.label}{option.detail ? <span className={styles.detail}>{option.detail}</span> : null}</span>
                                {isSelected ? <Icon name={'checkmark'} className={styles.check} /> : null}
                            </div>
                        );
                    })}
                </div>
            </div>
        </Overlay>
    );
};

export default Picker;
