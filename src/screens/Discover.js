// Discover: one catalog at a time as a grid, chosen with the filters on top
// (type, catalog, genre...), like Stremio's own TV app.
import classNames from 'classnames';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Grid from '../components/Grid';
import FocusedHero from '../components/FocusedHero';
import { createStore } from '../common/store';
import { createStableItems } from '../common/stableLists';
import FilterButton from '../components/FilterButton';
import Picker from '../components/Picker';
import ItemMenu from '../components/ItemMenu';
import { replace } from '../router';
import { poster } from '../common/images';
import { typeName } from '../common/types';
import { t } from '../common/i18n';
import { FILTERS, applyFilters, isActive, loadFilters, saveFilters } from '../common/discoverFilters';
import page from './Page.less';
import styles from './Discover.less';

// The poster in focus, for the hero.
const focused = createStore(null);

const HIDDEN_EXTRA = ['search', 'skip'];

const fromCatalog = (item) => ({ ...item, poster: poster(item.poster) });
const sameInCatalog = (shown, item) => shown.id === item.id && shown.type === item.type && shown.name === item.name && shown.watched === item.watched && shown.inLibrary === item.inLibrary && shown.poster === poster(item.poster);

const extraName = (name) => (name === 'genre' ? t('GENRE_ANY') : name.charAt(0).toUpperCase() + name.slice(1));

const Discover = ({ active, params, query }) => {
    const action = useMemo(() => {
        if (params.transportUrl && params.type && params.catalogId) {
            return {
                action: 'Load',
                args: {
                    model: 'CatalogWithFilters',
                    args: {
                        request: {
                            base: params.transportUrl,
                            path: { resource: 'catalog', type: params.type, id: params.catalogId, extra: Object.keys(query).map((name) => [name, query[name]]) },
                        },
                    },
                },
            };
        }
        return { action: 'Load', args: { model: 'CatalogWithFilters', args: null } };
    }, [params.transportUrl, params.type, params.catalogId, JSON.stringify(query)]);
    const discover = useModelState({ model: 'discover', action, deps: ['ctx'] });
    const [picker, setPicker] = useState(null);
    const [menuItem, setMenuItem] = useState(null);
        const pageRequested = useRef(0);

    const selectable = discover?.selectable ?? { types: [], catalogs: [], extra: [], nextPage: false };
    const content = discover?.catalog?.content ?? null;
    const allItems = useMemo(() => (content && content.type === 'Ready' ? content.content : []), [content]);
    // Year, runtime, IMDb rating and watched: applied here to the loaded
    // catalog (addons do not offer them), as in the web.
    const [localFilters, setLocalFilters] = useState(loadFilters);
    const filtering = isActive(localFilters);
    const stable = useMemo(() => createStableItems(fromCatalog, sameInCatalog), []);
    const items = useMemo(() => stable(applyFilters(allItems, localFilters).map(({ item }) => item)), [allItems, localFilters]);

    const selectedType = selectable.types.find((option) => option.selected);
    const selectedCatalog = selectable.catalogs.find((option) => option.selected);
    const extras = selectable.extra.filter((extra) => HIDDEN_EXTRA.indexOf(extra.name) === -1 && extra.options.length > 0);

    const filters = [
        {
            key: 'type',
            title: t('TYPE'),
            value: selectedType ? typeName(selectedType.type) : '',
            options: selectable.types.map((option) => ({ value: option.type, label: typeName(option.type), href: option.deepLinks.discover })),
            selected: selectedType ? selectedType.type : null,
        },
        {
            key: 'catalog',
            title: t('CATALOG'),
            value: selectedCatalog ? selectedCatalog.name : '',
            options: selectable.catalogs.map((option) => ({ value: `${option.addon.manifest.id}/${option.id}`, label: `${option.name} · ${option.addon.manifest.name}`, href: option.deepLinks.discover })),
            selected: selectedCatalog ? `${selectedCatalog.addon.manifest.id}/${selectedCatalog.id}` : null,
        },
        ...extras.map((extra) => {
            const chosen = extra.options.find((option) => option.selected);
            return {
                key: `extra-${extra.name}`,
                title: extraName(extra.name),
                value: chosen && chosen.value !== null ? chosen.value : extraName(extra.name),
                options: extra.options.map((option) => ({ value: option.value, label: option.value === null ? extraName(extra.name) : option.value, href: option.deepLinks.discover })),
                selected: chosen ? chosen.value : null,
            };
        }),
    ].filter((filter) => filter.options.length > 0).concat(Object.keys(FILTERS).map((key) => {
        const label = (value) => t(`DISCOVER_FILTER_${key.toUpperCase()}_${value.toUpperCase()}`);
        return {
            key: `local-${key}`,
            local: key,
            title: t(`DISCOVER_FILTER_${key.toUpperCase()}`),
            value: localFilters[key] === 'any' ? t(`DISCOVER_FILTER_${key.toUpperCase()}`) : label(localFilters[key]),
            options: FILTERS[key].map((value) => ({ value, label: label(value) })),
            selected: localFilters[key],
            active: localFilters[key] !== 'any',
        };
    }));

    const openPicker = (filter) => () => setPicker(filter);
    const closePicker = useCallback(() => setPicker(null), []);
    const pick = useCallback((value, option) => {
        if (picker && picker.local) {
            const next = { ...localFilters, [picker.local]: value };
            setLocalFilters(next);
            saveFilters(next);
            setPicker(null);
            return;
        }
        pageRequested.current = 0;
        replace(option.href);
    }, [picker, localFilters]);

    const onEnd = useCallback(() => {
        if (!selectable.nextPage || allItems.length <= pageRequested.current) return;
        pageRequested.current = allItems.length;
        core.dispatch({ action: 'CatalogWithFilters', args: { action: 'LoadNextPage' } }, 'discover');
    }, [selectable.nextPage, allItems.length]);
    // A filter can leave a page almost empty, with nothing to scroll to:
    // more pages come by themselves until the grid has enough (or 8 pages).
    const ready = content !== null && content.type === 'Ready';
    useEffect(() => {
        if (!filtering || !ready || items.length >= 24 || allItems.length >= 8 * 100) return;
        onEnd();
    }, [filtering, ready, items.length, allItems.length, onEnd]);

    const onFocusItem = useCallback((item) => focused.set(item), []);
    const closeMenu = useCallback(() => setMenuItem(null), []);

    let message = null;
    if (content === null || content.type === 'Loading') message = t('LOADING');
    else if (content.type === 'Err' || items.length === 0) message = t('EMPTY_CATALOG');

    return (
        <div className={classNames(page.page, page.heroPage)}>
            <div className={page.top}>
                <FocusedHero store={focused} />
            </div>
            <div className={page.below}>
                <div className={page.scroll} data-nav-scroll={'y'} data-nav-stay={'down'} data-nav-scroll-top={''} data-nav-scroll-margin={'1'}>
                    <div className={styles.filters} data-nav={'discover-filters'}>
                        {filters.map((filter) => (
                            <FilterButton key={filter.key} navKey={filter.key} value={filter.value} active={filter.active} onClick={openPicker(filter)} />
                        ))}
                    </div>
                    {message ? <div className={page.message}>{message}</div> : null}
                    <div className={page.body}>
                        <Grid key={`${params.transportUrl}/${params.type}/${params.catalogId}/${JSON.stringify(query)}/${JSON.stringify(localFilters)}`} id={'discover-grid'} items={items} onOpen={setMenuItem} onFocusItem={onFocusItem} onEnd={onEnd} />
                    </div>
                </div>
            </div>
            <Picker open={active && picker !== null} title={picker ? picker.title : ''} options={picker ? picker.options : []} selected={picker ? picker.selected : null} onSelect={pick} onClose={closePicker} />
            <ItemMenu item={active ? menuItem : null} onClose={closeMenu} withInfo={true} />
        </div>
    );
};

export default Discover;
