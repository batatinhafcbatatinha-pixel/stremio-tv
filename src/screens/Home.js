// Home: the focused title on top (hero) and the rows below, one in view at a
// time. Rows load a few ahead of the focus; posters get their images only
// near it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Row from '../components/Row';
import Hero from '../components/Hero';
import ItemMenu from '../components/ItemMenu';
import { createStore, useStore } from '../common/store';
import { poster } from '../common/images';
import { loadMetaPreview } from '../common/metaPreview';
import { t, isPortuguese } from '../common/i18n';
import styles from './Home.less';

const LOAD_AHEAD = 4;
const TYPE_NAMES = { movie: { pt: 'Filmes', en: 'Movies' }, series: { pt: 'Séries', en: 'Series' } };

const BOARD_LOAD = { action: 'Load', args: { model: 'CatalogsWithExtra', args: { extra: [] } } };

const focused = createStore(null);

const HomeHero = () => {
    const item = useStore(focused);
    const [extra, setExtra] = useState(null);
    useEffect(() => {
        setExtra(null);
        if (!item || (item.description && item.background)) return undefined;
        let cancelled = false;
        loadMetaPreview(item.type, item.id).then((meta) => {
            if (!cancelled && meta) setExtra(meta);
        });
        return () => {
            cancelled = true;
        };
    }, [item]);
    const shown = item && extra ? { ...extra, ...item, description: item.description || extra.description, background: item.background || extra.background, logo: item.logo || extra.logo } : item;
    return <Hero item={shown} background={shown?.background ?? null} />;
};

const libraryProgress = (item) => {
    const state = item.state ?? {};
    if (typeof item.progress === 'number') return item.progress;
    return state.duration > 0 ? state.timeOffset / state.duration : 0;
};

const fromLibrary = (item) => ({
    ...item,
    id: item.id ?? item._id,
    poster: poster(item.poster),
    progress: libraryProgress(item),
    isLibraryItem: true,
});

const fromCatalog = (item) => ({ ...item, poster: poster(item.poster) });

// The same mapped array for the same core array: rows whose catalog did not
// change keep their props and do not re-render.
const mapped = new WeakMap();
const mapOnce = (list, map) => {
    if (!mapped.has(list)) mapped.set(list, list.map(map));
    return mapped.get(list);
};

const typeName = (type) => {
    const names = TYPE_NAMES[type];
    if (!names) return type;
    return isPortuguese() ? names.pt : names.en;
};

const Home = ({ active }) => {
    const board = useModelState({ model: 'board', action: BOARD_LOAD, deps: ['ctx'], initial: { catalogs: [] } });
    const continueWatching = useModelState({ model: 'continue_watching_preview', initial: { items: [] } });
    const [focusedRow, setFocusedRow] = useState(0);
    const [deepestRow, setDeepestRow] = useState(0);
    const [menuItem, setMenuItem] = useState(null);
    const requested = useRef(-1);

    const catalogs = board?.catalogs ?? [];
    const rows = useMemo(() => {
        const list = [];
        const watching = Array.isArray(continueWatching?.items) ? mapOnce(continueWatching.items, fromLibrary) : [];
        if (watching.length > 0) list.push({ id: 'continue', title: t('CONTINUE_WATCHING'), items: watching });
        catalogs.forEach((catalog, index) => {
            const content = catalog.content;
            if (!content || content.type !== 'Ready' || content.content.length === 0) return;
            list.push({ id: `catalog-${catalog.addon?.transportUrl ?? ''}-${catalog.id}-${catalog.type}`, catalogIndex: index, title: `${catalog.name} · ${typeName(catalog.type)}`, items: mapOnce(content.content, fromCatalog) });
        });
        return list;
    }, [catalogs, continueWatching]);

    // Ask the core for the catalogs a few rows past the focused one.
    useEffect(() => {
        if (catalogs.length === 0) return;
        const row = rows[focusedRow];
        const from = row && typeof row.catalogIndex === 'number' ? row.catalogIndex : 0;
        const end = Math.min(catalogs.length - 1, from + LOAD_AHEAD);
        if (end <= requested.current) return;
        requested.current = end;
        core.dispatch({ action: 'CatalogsWithExtra', args: { action: 'LoadRange', args: { start: 0, end } } }, 'board');
    }, [catalogs.length, focusedRow, rows]);

    const onFocusItem = useCallback((item, index, rowIndex) => {
        focused.set(item);
        setFocusedRow(rowIndex);
        setDeepestRow((current) => Math.max(current, rowIndex));
    }, []);

    const closeMenu = useCallback(() => setMenuItem(null), []);

    return (
        <div className={styles.home} hidden={!active}>
            <div className={styles.hero}>
                <HomeHero />
            </div>
            <div className={styles.rows}>
                <div className={styles.track} data-nav-scroll={'y'}>
                    {rows.map((row, index) => (
                        <Row
                            key={row.id}
                            id={row.id}
                            rowIndex={index}
                            title={row.title}
                            items={row.items}
                            near={index <= Math.max(deepestRow, focusedRow) + 3}
                            isDefault={index === 0}
                            onFocusItem={onFocusItem}
                            onOpen={setMenuItem}
                        />
                    ))}
                </div>
            </div>
            <ItemMenu item={active ? menuItem : null} onClose={closeMenu} />
        </div>
    );
};

export default Home;
