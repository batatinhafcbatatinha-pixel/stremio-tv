// Library: the titles saved to the account, as a grid, filtered by type and
// sorted like the official app (last watched, name, most watched...).
import classNames from 'classnames';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Grid from '../components/Grid';
import FocusedHero from '../components/FocusedHero';
import { createStore } from '../common/store';
import { createStableItems } from '../common/stableLists';
import FilterButton from '../components/FilterButton';
import Picker from '../components/Picker';
import ItemMenu from '../components/ItemMenu';
import Button from '../components/Button';
import { go, replace } from '../router';
import { poster } from '../common/images';
import { typeName, sortName } from '../common/types';
import { t } from '../common/i18n';
import page from './Page.less';
import styles from './Discover.less';

// The poster in focus, for the hero.
const focused = createStore(null);

const fromLibrary = (item) => ({ ...item, id: item.id ?? item._id, poster: poster(item.poster), isLibraryItem: true });
const sameInLibrary = (shown, item) => shown.id === (item.id ?? item._id) && shown.name === item.name && shown.watched === item.watched && shown.progress === item.progress && shown.poster === poster(item.poster) && shown.deepLinks?.player === item.deepLinks?.player;

const Library = ({ active, params, query, user }) => {
    const action = useMemo(() => ({
        action: 'Load',
        args: { model: 'LibraryWithFilters', args: { request: { type: params.type ?? null, sort: query.sort ?? undefined } } },
    }), [params.type, query.sort]);
    const library = useModelState({ model: 'library', action, deps: ['ctx'] });
    const [picker, setPicker] = useState(null);
    const [menuItem, setMenuItem] = useState(null);
        const pageRequested = useRef(0);

    const selectable = library?.selectable ?? { types: [], sorts: [], nextPage: false };
    const catalog = library?.catalog ?? null;
    const stable = useMemo(() => createStableItems(fromLibrary, sameInLibrary), []);
    const items = useMemo(() => (Array.isArray(catalog) ? stable(catalog) : []), [catalog]);

    const selectedType = selectable.types.find((option) => option.selected);
    const selectedSort = selectable.sorts.find((option) => option.selected);
    const filters = [
        {
            key: 'type',
            title: t('TYPE'),
            value: typeName(selectedType ? selectedType.type : null),
            options: selectable.types.map((option) => ({ value: option.type, label: typeName(option.type), href: option.deepLinks.library })),
            selected: selectedType ? selectedType.type : null,
        },
        {
            key: 'sort',
            title: t('SORT'),
            value: selectedSort ? sortName(selectedSort.sort) : '',
            options: selectable.sorts.map((option) => ({ value: option.sort, label: sortName(option.sort), href: option.deepLinks.library })),
            selected: selectedSort ? selectedSort.sort : null,
        },
    ].filter((filter) => filter.options.length > 0);

    // Without an account the core still keeps a library on this TV: it shows
    // as soon as it has something, with a note that it stays here.
    const shown = Boolean(user) || items.length > 0;
    const closePicker = useCallback(() => setPicker(null), []);
    const pick = useCallback((value, option) => {
        pageRequested.current = 0;
        replace(option.href);
    }, []);
    const onEnd = useCallback(() => {
        if (!selectable.nextPage || items.length <= pageRequested.current) return;
        pageRequested.current = items.length;
        core.dispatch({ action: 'LibraryWithFilters', args: { action: 'LoadNextPage' } }, 'library');
    }, [selectable.nextPage, items.length]);
    const onFocusItem = useCallback((item) => focused.set(item), []);
    const closeMenu = useCallback(() => setMenuItem(null), []);

    return (
        <div className={classNames(page.page, page.heroPage)}>
            <div className={page.top}>
                <FocusedHero store={focused} />
            </div>
            <div className={page.below}>
                <div className={page.scroll} data-nav-scroll={'y'} data-nav-stay={'down'} data-nav-scroll-top={''} data-nav-scroll-margin={shown ? '1' : '40'}>
                    {!user && shown ? <div className={styles.guest}>{t('LIBRARY_GUEST_LOCAL')}</div> : null}
                    <div className={styles.filters} data-nav={'library-filters'} hidden={!shown}>
                        {filters.map((filter) => (
                            <FilterButton key={filter.key} navKey={filter.key} label={filter.title} value={filter.value} onClick={() => setPicker(filter)} />
                        ))}
                    </div>
                    {
                        !shown ?
                            <div className={page.message}>
                                <p>{t('NOT_LOGGED_IN')}</p>
                                <div data-nav={'library-login'} data-nav-autofocus={''}>
                                    <Button icon={'person'} label={t('SIGN_IN')} isDefault={true} onClick={() => go('/intro')} />
                                </div>
                            </div>
                            :
                            library && items.length === 0 ? <div className={page.message}>{t('EMPTY_LIBRARY')}</div> : null
                    }
                    <div className={page.body}>
                        <Grid key={`${params.type}/${query.sort}`} id={'library-grid'} items={items} onOpen={setMenuItem} onFocusItem={onFocusItem} onEnd={onEnd} />
                    </div>
                </div>
            </div>
            <Picker open={active && picker !== null} title={picker ? picker.title : ''} options={picker ? picker.options : []} selected={picker ? picker.selected : null} onSelect={pick} onClose={closePicker} />
            <ItemMenu item={active ? menuItem : null} onClose={closeMenu} withInfo={true} />
        </div>
    );
};

export default Library;
