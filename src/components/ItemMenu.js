// What Enter on a poster opens: watch, episodes, library. Over the screen,
// without leaving it.
import React from 'react';
import Overlay from './Overlay';
import Button from './Button';
import { HeroText } from './Hero';
import { core } from '../core/core';
import { go } from '../router';
import { t } from '../common/i18n';
import styles from './ItemMenu.less';

const ItemMenu = ({ item, onClose }) => {
    const open = item !== null;
    if (!open) return <Overlay open={false} onClose={onClose} />;
    const links = item.deepLinks ?? {};
    const isSeries = typeof links.metaDetailsVideos === 'string' && item.type === 'series';
    const resume = typeof links.player === 'string' && typeof item.progress === 'number' && item.progress > 0;
    const watchHref = resume ? links.player : (isSeries ? links.metaDetailsVideos : (links.metaDetailsStreams ?? links.metaDetailsVideos));
    const inLibrary = item.inLibrary === true || item.isLibraryItem === true;
    const toggleLibrary = () => {
        core.dispatch({ action: 'Ctx', args: inLibrary ? { action: 'RemoveFromLibrary', args: item.id } : { action: 'AddToLibrary', args: item } });
        onClose();
    };
    const open_ = (href) => () => {
        onClose();
        go(href);
    };
    return (
        <Overlay open={true} onClose={onClose}>
            <div className={styles.menu}>
                <HeroText item={item} />
                <div className={styles.actions} data-nav={'item-menu'} data-nav-autofocus={''}>
                    {watchHref ? <Button icon={'play'} label={resume ? t('RESUME') : t('PLAY')} isDefault={true} onClick={open_(watchHref)} /> : null}
                    {isSeries ? <Button icon={'episodes'} label={t('EPISODES')} onClick={open_(links.metaDetailsVideos)} /> : null}
                    {item.type !== 'other' ? <Button icon={inLibrary ? 'remove' : 'add'} label={inLibrary ? t('REMOVE_FROM_LIBRARY') : t('ADD_TO_LIBRARY')} onClick={toggleLibrary} /> : null}
                </div>
            </div>
        </Overlay>
    );
};

export default ItemMenu;
