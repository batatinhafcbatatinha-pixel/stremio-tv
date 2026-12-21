// Live TV: the channel catalogs of the installed addons (type "tv"), one row
// each. OK tunes in at once (the first playable source); CH+/CH- in the
// player move along the row the channel was picked in.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Row from '../components/Row';
import { poster } from '../common/images';
import { setLineup, tuneHref } from '../common/channels';
import { t } from '../common/i18n';
import { loadGuide, programmeAt } from '../common/onAir';
import page from './Page.less';
import styles from './Live.less';

const ACTION = { action: 'Load', args: { model: 'CatalogsWithExtra', args: { type: 'tv', extra: [] } } };

const LIVE_TIMEOUT_MS = 20000;

const fromCatalog = (item) => ({ ...item, poster: poster(item.poster) });

// The catalog's addon address: the core gives it only inside its Discover link
// (#/discover/<transportUrl>/<type>/<id>).
const addonUrlOf = (catalog) => {
    const link = catalog.deepLinks && catalog.deepLinks.discover;
    const match = typeof link === 'string' ? /^#\/discover\/([^/]+)\//.exec(link) : null;
    return match ? decodeURIComponent(match[1]) : null;
};

const Live = () => {
    const live = useModelState({ model: 'search', action: ACTION, initial: { catalogs: [] } });
    const [focusedRow, setFocusedRow] = useState(0);
    const requested = useRef(-1);

    const catalogs = live?.catalogs ?? [];
    const rows = useMemo(() => {
        const list = [];
        catalogs.forEach((catalog, index) => {
            const content = catalog.content;
            if (!content || content.type !== 'Ready' || content.content.length === 0) return;
            const addon = catalog.addon && catalog.addon.manifest ? catalog.addon.manifest.name : '';
            const title = addon && catalog.name.indexOf(addon) === -1 ? `${catalog.name} · ${addon}` : catalog.name;
            // Unique even for an addon installed twice (see Home.js).
            list.push({ id: `live-${index}-${catalog.addon?.manifest?.id ?? ''}-${catalog.id}`, catalogIndex: index, title, addonUrl: addonUrlOf(catalog), items: content.content.map(fromCatalog) });
        });
        return list;
    }, [catalogs]);
    const pending = catalogs.length === 0 || catalogs.some((catalog) => catalog.content && catalog.content.type === 'Loading');
    // An addon that never answers (an old LAN address) would keep "Loading"
    // on screen forever: after a while say which ones did not answer.
    const [waited, setWaited] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setWaited(true), LIVE_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, []);
    const loading = pending && !waited;
    const silent = useMemo(() => {
        const names = catalogs
            .filter((catalog) => !catalog.content || catalog.content.type !== 'Ready')
            .map((catalog) => (catalog.addon && catalog.addon.manifest ? catalog.addon.manifest.name : catalog.name))
            .filter(Boolean);
        return Array.from(new Set(names));
    }, [catalogs]);

    useEffect(() => {
        if (catalogs.length === 0) return;
        // Channel catalogs are few and light: all of them at once.
        const end = catalogs.length - 1;
        if (end <= requested.current) return;
        requested.current = end;
        core.dispatch({ action: 'CatalogsWithExtra', args: { action: 'LoadRange', args: { start: 0, end } } }, 'search');
    }, [catalogs.length]);

    const rowsRef = useRef(rows);
    rowsRef.current = rows;
    // What is on air on the focused channel: asked once the focus rests on
    // it (not on every channel passed by), from its addon's guide.
    const [focused, setFocused] = useState(null);
    const [onAir, setOnAir] = useState(null);
    const onFocusItem = useCallback((item, index, rowIndex) => {
        setFocusedRow(rowIndex);
        setFocused({ item, addonUrl: rowsRef.current[rowIndex] ? rowsRef.current[rowIndex].addonUrl : null });
    }, []);
    useEffect(() => {
        setOnAir(null);
        if (focused === null || !focused.addonUrl) return undefined;
        let cancelled = false;
        let tick = null;
        const timer = setTimeout(() => {
            loadGuide(focused.addonUrl, focused.item.type, focused.item.id).then((videos) => {
                if (cancelled || videos === null) return;
                const update = () => setOnAir(programmeAt(videos) ? { channel: focused.item.name, ...programmeAt(videos) } : null);
                update();
                tick = setInterval(update, 30000);
            });
        }, 500);
        return () => {
            cancelled = true;
            clearTimeout(timer);
            clearInterval(tick);
        };
    }, [focused]);
    const tune = useCallback((item) => {
        const row = rowsRef.current.find((candidate) => candidate.items.some((other) => other.id === item.id));
        setLineup(row ? row.items : [item], row ? row.addonUrl : null);
        window.location.hash = tuneHref(item.type, item.id).slice(1);
    }, []);

    return (
        <div className={page.page}>
            <div className={page.scroll} data-nav-scroll={'y'} data-nav-scroll-margin={'7.5'}>
                <div className={page.header}><h1 className={page.title}>{t('LIVE_TV')}</h1></div>
                {rows.length === 0 ? <div className={page.message}>{loading ? t('LOADING') : silent.length > 0 ? t('LIVE_UNREACHABLE', { names: silent.join(', ') }) : t('LIVE_EMPTY')}</div> : null}
                <div className={styles.rows}>
                    {rows.map((row, index) => (
                        <Row
                            key={row.id}
                            id={row.id}
                            rowIndex={index}
                            title={row.title}
                            items={row.items}
                            near={index <= focusedRow + 3}
                            isDefault={index === 0}
                            onFocusItem={onFocusItem}
                            onOpen={tune}
                        />
                    ))}
                </div>
            </div>
            {/* Fixed at the bottom: the rows scroll under the page title. */}
            {onAir ?
                <div className={styles.onAir}>
                    <span className={styles.onAirLabel}>{t('ON_AIR')}</span>
                    <span className={styles.onAirTitle}>{onAir.title}</span>
                    <span className={styles.onAirBar}><span className={styles.onAirFill} style={{ width: `${Math.round(onAir.progress * 100)}%` }} /></span>
                    <span className={styles.onAirLeft}>{t('MINUTES_LEFT', { minutes: onAir.minutesLeft })}</span>
                </div>
                :
                null}
        </div>
    );
};

export default Live;
