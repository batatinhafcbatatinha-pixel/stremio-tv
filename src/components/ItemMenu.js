// What Enter on a poster opens: watch, episodes, library. Over the screen,
// without leaving it. On Home the hero above already shows the title; on a
// grid (`withInfo`) the menu shows the poster, name and synopsis itself.
import React from 'react';
import Overlay from './Overlay';
import Button from './Button';
import { core } from '../core/core';
import { go } from '../router';
import { t } from '../common/i18n';
import { imdbRating, genres as genresOf } from '../common/images';
import { LISTS, isInList, toggle as toggleList } from '../common/customLists';
import useCustomLists from '../common/useCustomLists';
import styles from './ItemMenu.less';

const Info = ({ item }) => {
    const rating = imdbRating(item);
    const facts = [item.releaseInfo, rating ? `IMDb ${rating}` : null, ...(genresOf(item) || []).slice(0, 2)].filter(Boolean).join('  ·  ');
    return (
        <div className={styles.info}>
            {item.poster ? <img className={styles.poster} src={item.poster} alt={''} /> : null}
            <div className={styles.text}>
                <div className={styles.name}>{item.name}</div>
                {facts ? <div className={styles.facts}>{facts}</div> : null}
                {item.description ? <p className={styles.description}>{item.description}</p> : null}
            </div>
        </div>
    );
};

const ItemMenu = ({ item, onClose, withInfo }) => {
    const lists = useCustomLists();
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
        <Overlay open={true} onClose={onClose} className={withInfo ? styles.sheet : styles.overlay}>
            <div className={styles.menu}>
                {withInfo ? <Info item={item} /> : null}
                <div className={styles.actions} data-nav={'item-menu'} data-nav-autofocus={''}>
                    {watchHref ? <Button icon={'play'} label={resume ? t('RESUME') : t('PLAY')} isDefault={true} onClick={open_(watchHref)} /> : null}
                    {/* Resuming skips the sources: they stay one step away, to pick another. */}
                    {resume && typeof links.metaDetailsStreams === 'string' ? <Button icon={'link'} label={t('CHOOSE_SOURCE')} onClick={open_(links.metaDetailsStreams)} navKey={'sources'} /> : null}
                    {isSeries ? <Button icon={'episodes'} label={t('EPISODES')} onClick={open_(links.metaDetailsVideos)} /> : null}
                    {item.type !== 'other' ? <Button icon={inLibrary ? 'remove' : 'add'} label={inLibrary ? t('REMOVE_FROM_LIBRARY') : t('ADD_TO_LIBRARY')} onClick={toggleLibrary} /> : null}
                    {item.type === 'movie' || item.type === 'series' ? LISTS.map((name) => {
                        const inList = isInList(lists, name, item.id);
                        return <Button key={name} icon={inList ? 'checkmark' : 'add'} label={t(`LISTS_${name.toUpperCase()}`)} onClick={() => toggleList(name, item)} navKey={`list-${name}`} />;
                    }) : null}
                </div>
            </div>
        </Overlay>
    );
};

export default ItemMenu;
