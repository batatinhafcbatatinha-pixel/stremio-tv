// Home: the focused title on top (hero) and the rows below, one in view at a
// time. Rows load a few ahead of the focus; posters get their images only
// near it.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Row from '../components/Row';
import { createStableLists } from '../common/stableLists';
import { loadEnd } from '../common/loadEnd';
import { createRepeatCheck } from '../common/repeatedRows';
import FocusedHero from '../components/FocusedHero';
import ItemMenu from '../components/ItemMenu';
import Button from '../components/Button';
import { go } from '../router';
import navigation from '../nav/navigation';
import { createStore } from '../common/store';
import { poster } from '../common/images';
import { onDisabledAddons } from '../common/disabledAddons';
import { t } from '../common/i18n';
import { typeName } from '../common/types';
import useCustomLists from '../common/useCustomLists';
import { toBoardItem } from '../common/customLists';
import { recommend } from '../common/tasteProfile';
import { SMALL_TV } from '../common/smallTv';
import styles from './Home.less';

// "Recommended for you": from the watch history (never what was already
// watched), refreshed every few hours. Same as the web fork.
const RECOMMENDED_KEY = 'taste.recommendations';
const RECOMMENDED_MS = 6 * 60 * 60 * 1000;
const cachedRecommendations = () => {
    try {
        const value = JSON.parse(window.localStorage.getItem(RECOMMENDED_KEY) || 'null');
        return value && Date.now() - value.at < RECOMMENDED_MS && Array.isArray(value.items) ? value.items : null;
    } catch (error) {
        return null;
    }
};
const useRecommendations = () => {
    const [items, setItems] = useState(() => cachedRecommendations() || []);
    useEffect(() => {
        if (cachedRecommendations() !== null) return undefined;
        let cancelled = false;
        // After the board: the first rows come first.
        const timer = setTimeout(() => {
            recommend({ limit: 20 })
                .then((result) => {
                    if (cancelled) return;
                    setItems(result.items);
                    try {
                        window.localStorage.setItem(RECOMMENDED_KEY, JSON.stringify({ at: Date.now(), items: result.items }));
                    } catch (error) {
                        // storage full
                    }
                })
                .catch(() => null);
        }, 4000);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, []);
    return items;
};

const LOAD_AHEAD = 4;
// Rows further down are asked for once focus rests on a row: every catalog
// that answers re-renders the home, and while ↑↓ is pressed that work
// landed in the frames of the keys.
const LOAD_REST = 400;
// Board states at most this often while catalogs answer (same reason).
const BOARD_THROTTLE = 400;

const BOARD_LOAD = { action: 'Load', args: { model: 'CatalogsWithExtra', args: { extra: [] } } };

const focused = createStore(null);

const libraryProgress = (item) => {
    const state = item.state ?? {};
    // The core gives a percentage (0-100); the posters draw a fraction.
    if (typeof item.progress === 'number') return item.progress / 100;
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
const fromListEntry = (entry) => fromCatalog(toBoardItem(entry));

// The same mapped array for the same core array: rows whose catalog did not
// change keep their props and do not re-render.
const mapped = new WeakMap();
const mapOnce = (list, map) => {
    if (!mapped.has(list)) mapped.set(list, list.map(map));
    return mapped.get(list);
};

const sameCatalogItem = (mapped, item) => mapped.id === item.id && mapped.name === item.name && mapped.poster === poster(item.poster);

const SERVER_STARTS_MS = 12000;

const Home = ({ active }) => {
    const stableCatalogs = useMemo(() => createStableLists(fromCatalog, sameCatalogItem), []);
    // "Continue watching" is filtered again on every board state: same items, same array.
    const stableWatching = useMemo(() => createStableLists((item) => item, (kept, item) => kept === item), []);
    const board = useModelState({ model: 'board', action: BOARD_LOAD, deps: ['ctx'], throttle: BOARD_THROTTLE, initial: { catalogs: [] } });
    const continueWatching = useModelState({ model: 'continue_watching_preview', initial: { items: [] } });
    const [focusedRow, setFocusedRow] = useState(0);
    const [menuItem, setMenuItem] = useState(null);
    const requested = useRef(-1);
    const lists = useCustomLists();
    // No streaming server (a Samsung, or the PC off): say where to set it.
    const server = useModelState({ model: 'streaming_server' });
    // The TV's own starts with the app, a few seconds after the home is up.
    const serverFailed = !!(server && server.settings && server.settings.type === 'Err');
    const [serverMissing, setServerMissing] = useState(false);
    useEffect(() => {
        if (!serverFailed) {
            setServerMissing(false);
            return undefined;
        }
        const timer = setTimeout(() => setServerMissing(true), SERVER_STARTS_MS);
        return () => clearTimeout(timer);
    }, [serverFailed]);
    useLayoutEffect(() => navigation.settle(), [serverMissing]);
    const recommended = useRecommendations();

    const catalogs = board?.catalogs ?? [];
    const rows = useMemo(() => {
        const list = [];
        // Abandoned titles leave "Continue watching".
        const abandoned = new Set(lists.abandoned.map((entry) => entry.id));
        const [watching] = stableWatching([['continue', (Array.isArray(continueWatching?.items) ? mapOnce(continueWatching.items, fromLibrary) : []).filter((item) => !abandoned.has(item.id))]]);
        if (watching.length > 0) list.push({ id: 'continue', title: t('CONTINUE_WATCHING'), items: watching });
        ['favorites', 'rewatch'].forEach((name) => {
            if (lists[name].length > 0) list.push({ id: `list-${name}`, title: t(`LISTS_${name.toUpperCase()}`), items: mapOnce(lists[name], fromListEntry) });
        });
        if (recommended.length > 0) list.push({ id: 'recommended', title: t('BOARD_RECOMMENDED'), items: mapOnce(recommended, fromCatalog) });
        const ready = [];
        const repeated = createRepeatCheck();
        catalogs.forEach((catalog, index) => {
            const content = catalog.content;
            if (!content || content.type !== 'Ready' || content.content.length === 0 || repeated(catalog, content.content)) return;
            // The board's addon has no transportUrl, and one addon installed
            // twice lists the same catalogs twice: the board index keeps the
            // row ids (React keys, data-nav) unique. The board keeps its order.
            ready.push({ id: `catalog-${index}-${catalog.addon?.manifest?.id ?? ''}-${catalog.id}-${catalog.type}`, catalogIndex: index, title: `${catalog.name} · ${typeName(catalog.type)}`, content: content.content });
        });
        const items = stableCatalogs(ready.map((row) => [row.id, row.content]));
        ready.forEach(({ content, ...row }, index) => list.push({ ...row, items: items[index] }));
        return list;
    }, [catalogs, continueWatching, lists, recommended]);

    // The first rows go out with the board's Load (BOARD_LOAD only lists the
    // catalogs), not one state round later; the core skips indexes past the end.
    useEffect(() => {
        requested.current = LOAD_AHEAD;
        core.dispatch({ action: 'CatalogsWithExtra', args: { action: 'LoadRange', args: { start: 0, end: LOAD_AHEAD } } }, 'board');
    }, []);

    // An addon turned on or off: the board asks its addons again.
    useEffect(() => onDisabledAddons(() => {
        core.dispatch({ action: 'Unload' }, 'board');
        core.dispatch(BOARD_LOAD, 'board');
        core.dispatch({ action: 'CatalogsWithExtra', args: { action: 'LoadRange', args: { start: 0, end: Math.max(requested.current, LOAD_AHEAD) } } }, 'board');
    }), []);

    // Ask the core for the catalogs a few rows past the focused one.
    const focusedCatalog = rows[focusedRow]?.catalogIndex ?? 0;
    const end = loadEnd(catalogs, focusedCatalog, LOAD_AHEAD);
    useEffect(() => {
        if (catalogs.length === 0 || end <= requested.current) return undefined;
        const timer = setTimeout(() => {
            requested.current = end;
            core.dispatch({ action: 'CatalogsWithExtra', args: { action: 'LoadRange', args: { start: 0, end } } }, 'board');
        }, LOAD_REST);
        return () => clearTimeout(timer);
    }, [catalogs.length === 0, end, focusedRow]);

    const onFocusItem = useCallback((item, index, rowIndex) => {
        focused.set(item);
        setFocusedRow(rowIndex);
    }, []);

    const closeMenu = useCallback(() => setMenuItem(null), []);

    return (
        <div className={styles.home} hidden={!active}>
            <div className={styles.hero}>
                <FocusedHero store={focused} />
            </div>
            <div className={styles.rows}>
                {/* Down on the last row loaded so far went to the sidebar's profile. */}
                <div className={styles.track} data-nav-scroll={'y'} data-nav-stay={'down'}>
                    {serverMissing ?
                        <section className={styles.warning} data-nav-anchor={''} data-nav={'server-warning'}>
                            <span className={styles.warningText}>{t('TV_SERVER_UNAVAILABLE')}</span>
                            <Button icon={'settings'} label={t('TV_SERVER_SET_ADDRESS')} onClick={() => go('/settings')} navKey={'server-warning'} />
                        </section>
                        :
                        null}
                    {rows.map((row, index) => (
                        <Row
                            key={row.id}
                            id={row.id}
                            rowIndex={index}
                            title={row.title}
                            items={row.items}
                            near={index >= focusedRow - (SMALL_TV ? 0 : 1) && index <= focusedRow + (SMALL_TV ? 1 : 2)}
                            isDefault={index === 0}
                            warm={index === 0}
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
