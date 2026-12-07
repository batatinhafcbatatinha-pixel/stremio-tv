// A question with two answers (exit the app?).
import React from 'react';
import Overlay from './Overlay';
import Button from './Button';
import styles from './Dialog.less';

const Dialog = ({ open, title, confirm, cancel, onConfirm, onCancel }) => (
    <Overlay open={open} onClose={onCancel} className={styles.dialog}>
        <div className={styles.box}>
            <div className={styles.title}>{title}</div>
            <div className={styles.actions} data-nav={'dialog'} data-nav-autofocus={''}>
                <Button label={cancel} isDefault={true} onClick={onCancel} />
                <Button label={confirm} onClick={onConfirm} />
            </div>
        </div>
    </Overlay>
);

export default Dialog;
