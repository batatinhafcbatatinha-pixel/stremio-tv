// A layer over the screen that owns the remote while open: only its areas
// can be reached, it takes focus when it appears and Back closes it.
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import classNames from 'classnames';
import navigation from '../nav/navigation';
import styles from './Overlay.less';

export const useBackHandler = (active, handler) => {
    useEffect(() => {
        if (!active) return undefined;
        return navigation.intercept((action) => {
            if (action !== 'back') return false;
            handler();
            return true;
        });
    }, [active, handler]);
};

const Overlay = ({ open, onClose, className, children, side }) => {
    useBackHandler(open, onClose);
    if (!open) return null;
    // At the app's root, over everything: a screen is its own stacking
    // context, so from inside it the side bar stayed on top of the overlay.
    return createPortal(
        <div className={classNames(styles.overlay, { [styles.side]: side }, className)} data-nav-scope={''}>
            <div className={styles.panel}>{children}</div>
        </div>,
        document.getElementById('overlays') ?? document.body,
    );
};

export default Overlay;
