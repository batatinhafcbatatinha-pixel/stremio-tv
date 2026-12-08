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

applyTheme(savedTheme());

const sync = () => {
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
        registerKeys();
        registerVoice();
        navigation.start();
        sync();
        root.render(<App />);
        const splash = document.getElementById('splash');
        if (splash) splash.remove();
    })
    .catch((error) => {
        console.error('Core failed to start:', error);
        document.getElementById('app').textContent = `Stremio TV: ${error && error.message ? error.message : error}`;
    });
