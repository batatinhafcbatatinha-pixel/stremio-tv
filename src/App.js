// The screens. Home stays mounted under the others (and a title's screen
// under the player), so going back is instant and lands where focus was.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Home from './screens/Home';
import Detail from './screens/Detail';
import Player from './player/Player';
import Dialog from './components/Dialog';
import navigation from './nav/navigation';
import useModelState from './core/useModelState';
import { useRoute } from './router';
import { exitApp } from './common/platform';
import { setLanguage, t } from './common/i18n';
import styles from './App.less';

const App = () => {
    const route = useRoute();
    const [lastDetail, setLastDetail] = useState(null);
    const [askExit, setAskExit] = useState(false);
    const ctx = useModelState({ model: 'ctx' });

    useEffect(() => {
        if (route.name === 'detail') setLastDetail(route.params);
        if (route.name === 'home') setLastDetail(null);
    }, [route]);

    const language = ctx?.profile?.settings?.interfaceLanguage;
    useEffect(() => setLanguage(language), [language]);

    const routeRef = useRef(route);
    routeRef.current = route;
    useEffect(() => {
        navigation.onBack(() => {
            if (routeRef.current.name === 'home') setAskExit(true);
            else window.history.back();
        });
    }, []);

    const closeExit = useCallback(() => setAskExit(false), []);

    const detailParams = route.name === 'detail' ? route.params : (route.name === 'player' ? lastDetail : null);
    return (
        <div className={styles.app}>
            <Home active={route.name === 'home'} />
            {
                detailParams ?
                    <div className={styles.screen} hidden={route.name !== 'detail'}>
                        <Detail params={detailParams} />
                    </div>
                    :
                    null
            }
            {route.name === 'player' ? <div className={styles.screen}><Player key={route.path} params={route.params} /></div> : null}
            <Dialog open={askExit} title={t('EXIT_QUESTION')} confirm={t('EXIT')} cancel={t('CANCEL')} onConfirm={exitApp} onCancel={closeExit} />
        </div>
    );
};

export default App;
