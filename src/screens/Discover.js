// Discover: one catalog at a time as a grid, chosen with the filters on top
// (type, catalog, genre...), like Stremio's own TV app.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Grid from '../components/Grid';
import FilterButton from '../components/FilterButton';
import Picker from '../components/Picker';
import ItemMenu from '../components/ItemMenu';
import { replace } from '../router';
import { poster } from '../common/images';
import { typeName } from '../common/types';
import { t } from '../common/i18n';
import page from './Page.less';
import styles from './Discover.less';

const HIDDEN_EXTRA = ['search', 'skip'];

const fromCatalog = (item) => ({ ...item, poster: poster(item.poster) });

const extraName = (name) => (name === 'genre' ? t('GENRE_ANY') : name.charAt(0).toUpperCase() + name.slice(1));

const yearOf = (item) => {
    if (typeof item.releaseInfo === 'string' && item.releaseInfo.length > 0) return item.releaseInfo;
    return typeof item.released === 'string' ? item.released.slice(0, 4) : null;
};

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
    const [focused, setFocused] = useState(null);
    const pageRequested = useRef(0);

    const selectable = discover?.selectable ?? { types: [], catalogs: [], extra: [], nextPage: false };
    const content = discover?.catalog?.content ?? null;
    const items = useMemo(() => (content && content.type === 'Ready' ? content.content.map(fromCatalog) : []), [content]);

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
    ].filter((filter) => filter.options.length > 0);

    const openPicker = (filter) => () => setPicker(filter);
    const closePicker = useCallback(() => setPicker(null), []);
    const pick = useCallback((value, option) => {
        pageRequested.current = 0;
        replace(option.href);
    }, []);

    const onEnd = useCallback(() => {
        if (!selectable.nextPage || items.length <= pageRequested.current) return;
        pageRequested.current = items.length;
        core.dispatch({ action: 'CatalogWithFilters', args: { action: 'LoadNextPage' } }, 'discover');
    }, [selectable.nextPage, items.length]);

    const onFocusItem = useCallback((item) => setFocused(item), []);
    const closeMenu = useCallback(() => setMenuItem(null), []);

    let message = null;
    if (content === null || content.type === 'Loading') message = t('LOADING');
    else if (content.type === 'Err' || items.length === 0) message = t('EMPTY_CATALOG');

    const facts = focused ? [yearOf(focused), focused.imdbRating ? `IMDb ${focused.imdbRating}` : null].filter(Boolean).join('   ') : '';
    return (
        <div className={page.page}>
            <div className={page.scroll} data-nav-scroll={'y'} data-nav-scroll-margin={'13'}>
                <div className={page.header}>
                    <h1 className={page.title}>{t('DISCOVER')}</h1>
                </div>
                <div className={styles.filters} data-nav={'discover-filters'}>
                    {filters.map((filter) => (
                        <FilterButton key={filter.key} navKey={filter.key} value={filter.value} onClick={openPicker(filter)} />
                    ))}
                </div>
                <div className={styles.focused}>
                    {focused ? <span className={styles.name}>{focused.name}</span> : null}
                    {facts ? <span className={styles.facts}>{facts}</span> : null}
                </div>
                {message ? <div className={page.message}>{message}</div> : null}
                <div className={page.body}>
                    <Grid key={`${params.transportUrl}/${params.type}/${params.catalogId}/${JSON.stringify(query)}`} id={'discover-grid'} items={items} onOpen={setMenuItem} onFocusItem={onFocusItem} onEnd={onEnd} />
                </div>
            </div>
            <Picker open={active && picker !== null} title={picker ? picker.title : ''} options={picker ? picker.options : []} selected={picker ? picker.selected : null} onSelect={pick} onClose={closePicker} />
            <ItemMenu item={active ? menuItem : null} onClose={closeMenu} withInfo={true} />
        </div>
    );
};

export default Discover;
