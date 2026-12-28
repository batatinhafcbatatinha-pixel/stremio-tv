// The screens. Home stays mounted under the others, and so does the last
// side bar screen under a title and the player, so going back is instant and
// lands where focus was.
import React, { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { useTvServer } from './common/tvServer';
import Home from './screens/Home';
import Search from './screens/Search';
import Discover from './screens/Discover';
import Library from './screens/Library';
import Settings from './screens/Settings';
import Login from './screens/Login';
import Stats from './screens/Stats';
import Addons from './screens/Addons';
import Live from './screens/Live';
import Detail from './screens/Detail';
// The player (stremio-video, hls.js: about half of the code) is parsed
// only when needed, so the app starts faster; it is fetched in the
// background a few seconds after start, so the first play does not wait.
const loadPlayer = () => import(/* webpackChunkName: "player" */ './player/Player');
const Player = React.lazy(loadPlayer);
const PRELOAD_PLAYER_MS = 4000;
import Dialog from './components/Dialog';
import Sidebar from './components/Sidebar';
import ErrorBoundary from './components/ErrorBoundary';
import ThemeScene from './themes/ThemeScene';
import navigation from './nav/navigation';
import useModelState from './core/useModelState';
import { MAIN_ROUTES, replace, useRoute } from './router';
import { repaintImages } from './common/decoded';
import { SMALL_TV } from './common/smallTv';
import { exitApp } from './common/platform';
import { isPortuguese, setLanguage, t } from './common/i18n';
import { followAccountTheme } from './common/themes';
import { savePendingParty } from './player/party/watchParty';
import { useLiveTvAddon } from './common/liveTvAddon';
import ExtensionsRuntime from './common/ExtensionsRuntime';
import styles from './App.less';

const MainScreen = ({ route, active, ctx, user }) => {
    switch (route.name) {
        case 'search': return <Search active={active} query={route.query} />;
        case 'discover': return <Discover active={active} params={route.params} query={route.query} />;
        case 'live': return <Live active={active} />;
        case 'library': return <Library active={active} params={route.params} query={route.query} user={user} />;
        case 'addons': return <Addons active={active} addons={ctx?.profile?.addons} />;
        case 'settings': return <Settings active={active} ctx={ctx} />;
        default: return null;
    }
};

const App = () => {
    const route = useRoute();
    const [lastDetail, setLastDetail] = useState(null);
    const [base, setBase] = useState(route.name !== 'home' && MAIN_ROUTES.indexOf(route.name) !== -1 ? route : null);
    const [askExit, setAskExit] = useState(false);
    const ctx = useModelState({ model: 'ctx' });
    const streamingServer = useModelState({ model: 'streaming_server' });
    // The TV's own streaming server runs while it is the selected one.
    useTvServer(ctx?.profile?.settings?.streamingServerUrl);
    // The fork's live TV addon, installed once when it runs on the server's PC.
    useLiveTvAddon(ctx, streamingServer && streamingServer.selected ? streamingServer.selected.transportUrl : null);
    const user = ctx?.profile?.auth?.user ?? null;
    const isMain = MAIN_ROUTES.indexOf(route.name) !== -1;

    useEffect(() => {
        const timer = setTimeout(() => loadPlayer().catch(() => null), PRELOAD_PLAYER_MS);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (route.name === 'detail') setLastDetail(route.params);
        if (isMain) setLastDetail(null);
        if (isMain) setBase(route.name === 'home' ? null : route);
    }, [route]);

    const language = ctx?.profile?.settings?.interfaceLanguage;
    // Before the screens render, and they are mounted again when it changes
    // (key below): memoized rows and menus would keep the old texts.
    setLanguage(language);
    const languageKey = isPortuguese() ? 'pt' : 'en';
    const shownLanguage = useRef(languageKey);
    const placeBefore = useRef(null);
    if (shownLanguage.current !== languageKey) {
        shownLanguage.current = languageKey;
        placeBefore.current = navigation.place();
    }
    useLayoutEffect(() => {
        if (placeBefore.current) navigation.focusPlace(placeBefore.current);
        placeBefore.current = null;
    }, [languageKey]);

    // The theme follows the account (chosen here, on a phone or on a PC).
    const settingsLoaded = Boolean(ctx && ctx.profile && ctx.profile.settings);
    const accountTheme = settingsLoaded ? ctx.profile.settings.interfaceTheme : undefined;
    // A party invite opened on a title page waits there until a video plays.
    useEffect(() => {
        const keep = () => {
            try {
                savePendingParty(window.location.hash, window.sessionStorage);
            } catch (error) {
                // sessionStorage unavailable
            }
        };
        keep();
        window.addEventListener('hashchange', keep);
        return () => window.removeEventListener('hashchange', keep);
    }, []);

    useEffect(() => {
        if (settingsLoaded) followAccountTheme(accountTheme);
    }, [settingsLoaded, accountTheme]);

    const routeRef = useRef(route);
    routeRef.current = route;
    // Back from the player or another screen: artwork the TV blanked meanwhile
    // draws itself again (see common/decoded.js).
    useEffect(() => {
        const timer = setTimeout(repaintImages, 0);
        return () => clearTimeout(timer);
    }, [route.name]);
    useEffect(() => {
        navigation.onBack(() => {
            const name = routeRef.current.name;
            if (name === 'home') {
                // Deep in a row, Back first returns to its start; only from
                // there does it ask to exit, as on the TV's own apps.
                const focused = document.querySelector('[data-focused="true"]');
                const row = focused && Number(focused.getAttribute('data-index')) > 0 ? focused.closest('[data-nav]') : null;
                const first = row ? row.querySelector('[data-nav-item][data-index="0"]') : null;
                if (first) navigation.focus(first);
                else setAskExit(true);
            }
            // A side bar screen goes back to Home, as in the official app.
            else if (MAIN_ROUTES.indexOf(name) !== -1) replace('/');
            else window.history.back();
        });
    }, []);

    const closeExit = useCallback(() => setAskExit(false), []);
    const loggedIn = useCallback(() => {
        if (routeRef.current.name === 'intro') window.history.back();
    }, []);

    // The small TV (common/smallTv.js) ends the app when a film plays with the
    // other screens still in memory: there they go, and load again after it.
    const alone = SMALL_TV && route.name === 'player';
    const detailParams = route.name === 'detail' ? route.params : (route.name === 'player' && !alone ? lastDetail : null);
    return (
        <div className={classNames(styles.app, { [styles.withSidebar]: isMain })}>
            <React.Fragment key={languageKey}>
                <ThemeScene hidden={route.name === 'player'} route={route.name} className={styles.scene} />
                {/* Home stays mounted, hidden under the others: the screens are
                    see-through, so the theme's background and scene show. */}
                <div className={styles.home} hidden={route.name !== 'home'}>
                    {alone ? null : <ErrorBoundary resetKey={route.path}><Home active={route.name === 'home'} /></ErrorBoundary>}
                </div>
                {
                    base && !alone ?
                        <div key={base.name} className={styles.screen} hidden={route.name !== base.name}>
                            <ErrorBoundary resetKey={route.path}><MainScreen route={base} active={route.name === base.name} ctx={ctx} user={user} /></ErrorBoundary>
                        </div>
                        :
                        null
                }
                {isMain ? <Sidebar route={route.name} user={user} language={language} /> : null}
                {
                    detailParams ?
                        <div className={styles.screen} hidden={route.name !== 'detail'}>
                            <ErrorBoundary resetKey={route.path}><Detail params={detailParams} query={route.name === 'detail' ? route.query : {}} /></ErrorBoundary>
                        </div>
                        :
                        null
                }
                {route.name === 'player' ? <div className={styles.screen}><ErrorBoundary resetKey={route.path}><Suspense fallback={null}><Player key={route.path} params={route.params} /></Suspense></ErrorBoundary></div> : null}
                {route.name === 'stats' ? <div className={styles.screen}><ErrorBoundary resetKey={route.path}><Stats /></ErrorBoundary></div> : null}
                {route.name === 'intro' ? <div className={styles.screen}><ErrorBoundary resetKey={route.path}><Login onDone={loggedIn} /></ErrorBoundary></div> : null}
                <Dialog open={askExit} title={t('EXIT_QUESTION')} confirm={t('EXIT')} cancel={t('CANCEL')} onConfirm={exitApp} onCancel={closeExit} />
            </React.Fragment>
            <ExtensionsRuntime account={user ? user._id : null} streamingServerUrl={streamingServer && streamingServer.selected ? streamingServer.selected.transportUrl : null} />
            {/* Overlays (menus, pickers, prompts) open here, over the side bar. */}
            <div id={'overlays'} />
        </div>
    );
};

export default App;
