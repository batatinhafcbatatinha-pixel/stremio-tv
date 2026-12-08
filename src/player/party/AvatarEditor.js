// Copyright (C) 2017-2026 Smart code 203358507

// "My avatar": put the party avatar together part by part. Remote friendly:
// up and down pick the part, left and right change it, OK saves, Back cancels.

import React from 'react';
import classnames from 'classnames';
import { t } from '../../common/i18n';
import AvatarFigure from './AvatarFigure';
import { PARTS, choices, decodeLook, encodeLook, lookFromIndexes, randomIndexes } from './avatarModel';
import styles from './AvatarEditor.less';

const BACK_KEYS = new Set(['Escape', 'Backspace', 'GoBack', 'BrowserBack']);
const BACK_CODES = new Set([10009, 461]);

const step = (index, delta, count) => (index + delta + count) % count;

const AvatarEditor = ({ name, code, onSave, onCancel }) => {
    const [indexes, setIndexes] = React.useState(() => decodeLook(code, name));
    const [part, setPart] = React.useState(0);
    const look = React.useMemo(() => lookFromIndexes(indexes), [indexes]);
    const listRef = React.useRef(null);

    const change = React.useCallback((position, delta) => {
        setIndexes((current) => current.map((index, at) => (at === position ? step(index, delta, choices(PARTS[at]).length) : index)));
    }, []);
    const randomize = React.useCallback(() => setIndexes(randomIndexes()), []);
    const save = React.useCallback(() => onSave(encodeLook(indexes)), [indexes, onSave]);

    // Captures the keys before the player and the remote's spatial navigation.
    const stateRef = React.useRef({ part, save });
    stateRef.current = { part, save };
    React.useEffect(() => {
        const onKeyDown = (event) => {
            const current = stateRef.current;
            let handled = true;
            if (event.key === 'ArrowUp') setPart((index) => step(index, -1, PARTS.length));
            else if (event.key === 'ArrowDown') setPart((index) => step(index, 1, PARTS.length));
            else if (event.key === 'ArrowLeft') change(current.part, -1);
            else if (event.key === 'ArrowRight') change(current.part, 1);
            else if (event.key === 'Enter') current.save();
            // R on a keyboard, the red key on the remote.
            else if (event.key === 'r' || event.key === 'R' || event.keyCode === 403) randomize();
            else if (BACK_KEYS.has(event.key) || BACK_CODES.has(event.keyCode)) onCancel();
            else handled = false;
            if (handled) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [change, randomize, onCancel]);

    // Keep the chosen part in view on short screens.
    React.useEffect(() => {
        const row = listRef.current?.children[part];
        if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
    }, [part]);

    return (
        <div className={styles['backdrop']}>
            <div className={styles['editor']} role={'dialog'} aria-label={t('PARTY_AVATAR')}>
                <div className={styles['stage']}>
                    <AvatarFigure className={styles['front']} look={look} emote={'calm'} />
                    <AvatarFigure className={styles['back']} look={look} />
                </div>
                <div className={styles['side']}>
                    <div className={styles['title']}>{t('PARTY_AVATAR')}</div>
                    <div className={styles['parts']} ref={listRef}>
                        {
                            PARTS.map((item, position) => {
                                const options = choices(item);
                                const index = indexes[position];
                                return (
                                    <div
                                        key={item.key}
                                        className={classnames(styles['part'], { [styles['selected']]: position === part })}
                                        onClick={() => setPart(position)}>
                                        <span className={styles['label']}>{t(`PARTY_AVATAR_${item.key.toUpperCase()}`)}</span>
                                        <button type={'button'} tabIndex={-1} className={classnames(styles['arrow'], styles['previous'])} onClick={() => change(position, -1)} />
                                        <span className={styles['value']}>
                                            {item.colors ? <span className={styles['swatch']} style={{ backgroundColor: options[index] }} /> : null}
                                            {`${index + 1}/${options.length}`}
                                        </span>
                                        <button type={'button'} tabIndex={-1} className={classnames(styles['arrow'], styles['next'])} onClick={() => change(position, 1)} />
                                    </div>
                                );
                            })
                        }
                    </div>
                    <div className={styles['help']}>{t('PARTY_AVATAR_HELP')}</div>
                    <div className={styles['buttons']}>
                        <button type={'button'} tabIndex={-1} className={styles['button']} onClick={randomize}>{t('PARTY_AVATAR_RANDOM')}</button>
                        <button type={'button'} tabIndex={-1} className={styles['button']} onClick={onCancel}>{t('PARTY_AVATAR_CANCEL')}</button>
                        <button type={'button'} tabIndex={-1} className={classnames(styles['button'], styles['primary'])} onClick={save}>{t('PARTY_AVATAR_SAVE')}</button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AvatarEditor;
