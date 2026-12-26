// Stremio TV: a TV-only Stremio app (Samsung Tizen, LG webOS).
import './polyfills';
import './fileFetchInstall';
import React from 'react';
import { applyTheme, savedTheme } from './common/themes';
import { createRoot } from 'react-dom/client';
import './styles/global.less';
import App from './App';
import { startCore, core } from './core/core';
import navigation from './nav/navigation';
import { platformName, registerKeys } from './common/platform';
import { registerVoice } from './common/voice';
import { warmImages } from './common/decoded';
import { SMALL_TV } from './common/smallTv';

// Steps of the start, for the Web Inspector (performance.getEntriesByType
// ('mark')): tv:worker (index.html), tv:script, tv:core, tv:render, tv:sync.
const mark = (name) => {
    try {
        performance.mark(name);
    } catch (error) {
        // no User Timing
    }
};
mark('tv:script');
// The home's first posters, fetched and decoded while the core starts.
warmImages();

applyTheme(savedTheme());
if (SMALL_TV) document.documentElement.setAttribute('data-small-tv', '');

const sync = () => {
    mark('tv:sync');
    ['PullAddonsFromAPI', 'PullUserFromAPI', 'SyncLibraryWithAPI'].forEach((action) => {
        core.dispatch({ action: 'Ctx', args: { action, ...(action === 'PullUserFromAPI' ? { args: {} } : {}) } });
    });
    core.dispatch({ action: 'StreamingServer', args: { action: 'Reload' } });
};

const root = createRoot(document.getElementById('app'));

startCore({
    appVersion: process.env.VERSION,
    shellVersion: null,
    platform: 'web',
    os: platformName(),
    notificationTemplates: [],
})
    .then(() => {
        mark('tv:core');
        registerKeys();
        registerVoice();
        navigation.start();
        root.render(<App />);
        const splash = document.getElementById('splash');
        if (splash) splash.remove();
        // The account sync (addons, user, library from the API) after the
        // first frame: its state updates no longer land in the first render,
        // and the screens' own Load requests go out first.
        requestAnimationFrame(() => {
            mark('tv:render');
            setTimeout(sync, 0);
        });
    })
    .catch((error) => {
        console.error('Core failed to start:', error);
        document.getElementById('app').textContent = `Stremio TV: ${error && error.message ? error.message : error}`;
    });
