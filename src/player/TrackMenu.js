// A side list of choices (subtitles, audio, speed). Optional action rows on
// top (`actions`): OK runs them; one with onStep also takes left/right.
// An option with `header` is a group title, not a choice. A new `page`
// (a sub-list, such as one language's subtitles) takes the focus again.
import React, { useEffect, useRef } from 'react';
import classNames from 'classnames';
import Overlay from '../components/Overlay';
import Icon from '../components/Icon';
import navigation from '../nav/navigation';
import styles from './TrackMenu.less';

const TrackMenu = ({ open, title, options, onSelect, onClose, actions = [], page = '' }) => {
    const actionsRef = useRef(actions);
    actionsRef.current = actions;
    useEffect(() => {
        if (!open) return undefined;
        return navigation.intercept((key) => {
            if (key !== 'left' && key !== 'right') return false;
            const focused = document.querySelector('[data-nav=track-menu] [data-focused]');
            const id = focused ? focused.getAttribute('data-nav-key') : null;
            const action = actionsRef.current.find((item) => `action:${item.id}` === id);
            if (!action || !action.onStep) return false;
            action.onStep(key === 'left' ? -1 : 1);
            return true;
        });
    }, [open]);
    return (
        <Overlay open={open} onClose={onClose} side={true}>
            <div className={styles.title}>{title}</div>
            <div key={page} className={styles.viewport} data-nav={'track-menu'} data-nav-autofocus={''}>
                <div className={styles.list} data-nav-scroll={'y'} data-nav-scroll-clamp={''} data-nav-scroll-top={''}>
                    {actions.map((action) => (
                        <div
                            key={action.id}
                            className={classNames(styles.option, styles.action, { [styles.busy]: action.busy })}
                            data-nav-item={''}
                            data-nav-key={`action:${action.id}`}
                            onClick={action.onClick}
                        >
                            <span className={styles.label}>{action.label}</span>
                            {action.value ? <span className={styles.value}>{action.onStep ? `‹  ${action.value}  ›` : action.value}</span> : null}
                        </div>
                    ))}
                    {actions.length > 0 ? <div className={styles.divider} /> : null}
                    {options.map((option, index) => option.header ? (
                        <div key={`header-${index}`} className={styles.header}>{option.header}</div>
                    ) : (
                        <div
                            key={option.id ?? `none-${index}`}
                            className={classNames(styles.option, { [styles.selected]: option.selected })}
                            data-nav-item={''}
                            data-nav-key={String(option.id)}
                            data-nav-default={option.selected || option.default ? '' : undefined}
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
};

export default TrackMenu;
