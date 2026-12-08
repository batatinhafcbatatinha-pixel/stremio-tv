// Asks for a line of text (an address, a link): a field, then Use / Cancel.
// OK on the field opens the TV's keyboard; the error of the last try shows
// under it.
import React, { useEffect, useState } from 'react';
import Overlay from './Overlay';
import Button from './Button';
import { t } from '../common/i18n';
import styles from './TextPrompt.less';

const TextPrompt = ({ open, title, hint, initial, error, busy, onSubmit, onCancel }) => {
    const [value, setValue] = useState(initial || '');
    useEffect(() => {
        if (open) setValue(initial || '');
    }, [open]);
    const submit = () => {
        if (!busy) onSubmit(value.trim());
    };
    return (
        <Overlay open={open} onClose={onCancel} className={styles.prompt}>
            <div className={styles.box}>
                <div className={styles.title}>{title}</div>
                {hint ? <div className={styles.hint}>{hint}</div> : null}
                <div data-nav={'prompt-field'} data-nav-autofocus={''}>
                    <input
                        className={styles.input}
                        data-nav-item={''}
                        type={'text'}
                        value={value}
                        autoComplete={'off'}
                        spellCheck={false}
                        onChange={(event) => setValue(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.keyCode === 13) {
                                event.target.blur();
                                submit();
                            }
                        }}
                    />
                </div>
                <div className={styles.error}>{busy ? t('LOADING') : error || ''}</div>
                <div className={styles.actions} data-nav={'prompt-actions'}>
                    <Button label={t('USE')} isDefault={true} onClick={submit} />
                    <Button label={t('CANCEL')} onClick={onCancel} />
                </div>
            </div>
        </Overlay>
    );
};

export default TextPrompt;
