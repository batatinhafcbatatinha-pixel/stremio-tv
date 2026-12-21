// Search: a text field on top and one row per catalog that answered. OK on
// the field opens the TV keyboard; the search runs when typing pauses.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Row from '../components/Row';
import { createStableLists } from '../common/stableLists';
import { loadEnd } from '../common/loadEnd';
import Icon from '../components/Icon';
import ItemMenu from '../components/ItemMenu';
import { replace } from '../router';
import { poster } from '../common/images';
import { typeName } from '../common/types';
import { t } from '../common/i18n';
import page from './Page.less';
import styles from './Search.less';

const LOAD_AHEAD = 4;
// A pause in typing that searches; OK/Done on the keyboard searches at once.
const TYPE_DELAY = 450;

const fromCatalog = (item) => ({ ...item, poster: poster(item.poster) });
const sameItem = (mapped, item) => mapped.id === item.id && mapped.name === item.name && mapped.poster === poster(item.poster);

const Search = ({ active, query }) => {
    const text = typeof query.search === 'string' ? query.search : '';
    const action = useMemo(() => (text.length > 0 ?
        { action: 'Load', args: { model: 'CatalogsWithExtra', args: { extra: [['search', text]] } } }
        :
        { action: 'Unload' }), [text]);
    const search = useModelState({ model: 'search', action, initial: { catalogs: [] } });
    const requested = useRef(-1);
    // The first rows go out with the Load (which only lists the catalogs),
    // not one state round later; the core skips indexes past the end.
    useEffect(() => {
        if (text.length === 0) return;
        requested.current = LOAD_AHEAD;
        core.dispatch({ action: 'CatalogsWithExtra', args: { action: 'LoadRange', args: { start: 0, end: LOAD_AHEAD } } }, 'search');
    }, [action]);
    const [value, setValue] = useState(text);
    const [focusedRow, setFocusedRow] = useState(0);
    const [menuItem, setMenuItem] = useState(null);
    const timer = useRef(null);

    useEffect(() => setValue(text), [text]);

    const submit = useCallback((next) => {
        clearTimeout(timer.current);
        const clean = next.trim();
        if (clean === text) return;
        requested.current = -1;
        replace(clean.length > 0 ? `/search?search=${encodeURIComponent(clean)}` : '/search');
    }, [text]);

    const onChange = (event) => {
        const next = event.target.value;
        setValue(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => submit(next), TYPE_DELAY);
    };
    const onKeyDown = (event) => {
        if (event.keyCode === 13 || event.keyCode === 65376) {
            event.preventDefault();
            submit(event.target.value);
            event.target.blur();
        }
    };
    useEffect(() => () => clearTimeout(timer.current), []);

    const catalogs = search?.catalogs ?? [];
    // Rows already shown keep their items while other catalogs answer (see Home.js).
    const stable = useMemo(() => createStableLists(fromCatalog, sameItem), []);
    const rows = useMemo(() => {
        const list = [];
        catalogs.forEach((catalog, index) => {
            const content = catalog.content;
            if (!content || content.type !== 'Ready' || content.content.length === 0) return;
            // Unique even for an addon installed twice (see Home.js).
            list.push({ id: `search-${index}-${catalog.addon?.manifest?.id ?? ''}-${catalog.id}-${catalog.type}`, catalogIndex: index, title: `${catalog.name} · ${typeName(catalog.type)}`, content: content.content });
        });
        const items = stable(list.map((row) => [row.id, row.content]));
        return list.map(({ content, ...row }, index) => ({ ...row, items: items[index] }));
    }, [catalogs]);
    // Catalogs not asked yet still can answer: no "no results" before them.
    const loading = catalogs.some((catalog) => !catalog.content || catalog.content.type === 'Loading');

    useEffect(() => {
        if (catalogs.length === 0) return;
        const row = rows[focusedRow];
        const from = row ? row.catalogIndex : 0;
        const end = loadEnd(catalogs, from, LOAD_AHEAD);
        if (end <= requested.current) return;
        requested.current = end;
        core.dispatch({ action: 'CatalogsWithExtra', args: { action: 'LoadRange', args: { start: 0, end } } }, 'search');
    }, [catalogs, focusedRow, rows]);

    const onFocusItem = useCallback((item, index, rowIndex) => setFocusedRow(rowIndex), []);
    const closeMenu = useCallback(() => setMenuItem(null), []);

    let message = null;
    if (text.length > 0 && rows.length === 0) message = loading || catalogs.length === 0 ? t('LOADING') : t('NO_RESULTS', { query: text });

    return (
        <div className={page.page}>
            <div className={page.scroll} data-nav-scroll={'y'} data-nav-scroll-margin={'7.5'}>
                <div className={styles.bar} data-nav-anchor={''} data-nav={'search-field'} data-nav-autofocus={''}>
                    <label className={styles.field}>
                        <Icon name={'search'} className={styles.icon} />
                        <input
                            className={classNames(styles.input)}
                            data-nav-item={''}
                            type={'text'}
                            value={value}
                            placeholder={t('SEARCH_PLACEHOLDER')}
                            autoComplete={'off'}
                            spellCheck={false}
                            onChange={onChange}
                            onKeyDown={onKeyDown}
                        />
                        {value.length === 0 ? <span className={styles.hint}>{t('SEARCH_HINT')}</span> : null}
                    </label>
                </div>
                {message ? <div className={page.message}>{message}</div> : null}
                <div className={styles.rows}>
                    {rows.map((row, index) => (
                        <Row
                            key={row.id}
                            id={row.id}
                            rowIndex={index}
                            title={row.title}
                            items={row.items}
                            near={index <= focusedRow + 3}
                            isDefault={false}
                            enterAtStart={true}
                            onFocusItem={onFocusItem}
                            onOpen={setMenuItem}
                        />
                    ))}
                </div>
            </div>
            <ItemMenu item={active ? menuItem : null} onClose={closeMenu} withInfo={true} />
        </div>
    );
};

export default Search;
