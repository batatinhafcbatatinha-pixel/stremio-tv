// A list of choices sliding in from the right (a filter, a setting). The
// current one has focus when it opens; OK picks, Back closes.
import React from 'react';
import classNames from 'classnames';
import Overlay from './Overlay';
import Icon from './Icon';
import styles from './Picker.less';

const Picker = ({ open, title, options, selected, onSelect, onClose }) => (
    <Overlay open={open} onClose={onClose} side={true}>
        <div className={styles.title}>{title}</div>
        <div className={styles.viewport} data-nav={'picker'} data-nav-autofocus={''} data-nav-throttle={'110'}>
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

export default Picker;
