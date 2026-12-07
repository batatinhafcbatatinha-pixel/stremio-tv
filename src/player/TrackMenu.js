// A side list of choices (subtitles, audio, speed).
import React from 'react';
import classNames from 'classnames';
import Overlay from '../components/Overlay';
import Icon from '../components/Icon';
import styles from './TrackMenu.less';

const TrackMenu = ({ open, title, options, onSelect, onClose }) => (
    <Overlay open={open} onClose={onClose} side={true}>
        <div className={styles.title}>{title}</div>
        <div className={styles.viewport} data-nav={'track-menu'} data-nav-autofocus={''}>
            <div className={styles.list} data-nav-scroll={'y'} data-nav-scroll-clamp={''}>
                {options.map((option, index) => (
                    <div
                        key={option.id ?? `none-${index}`}
                        className={classNames(styles.option, { [styles.selected]: option.selected })}
                        data-nav-item={''}
                        data-nav-key={String(option.id)}
                        data-nav-default={option.selected ? '' : undefined}
                        data-nav-anchor={''}
                        onClick={() => onSelect(option.id)}
                    >
                        <span className={styles.label}>{option.label}</span>
                        {option.detail && option.detail !== option.label ? <span className={styles.detail}>{option.detail}</span> : null}
                        {option.selected ? <Icon name={'checkmark'} className={styles.check} /> : null}
                    </div>
                ))}
            </div>
        </div>
    </Overlay>
);

export default TrackMenu;
