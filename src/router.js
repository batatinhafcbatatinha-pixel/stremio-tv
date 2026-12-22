// Hash routes. The core makes deep links in the web app's format
// (#/detail/<type>/<id>[/<videoId>], #/player/...), so the same paths are used.
import { useEffect, useState } from 'react';

const ROUTES = [
    { name: 'home', pattern: /^\/?(?:board)?$/, params: [] },
    { name: 'search', pattern: /^\/search$/, params: [] },
    { name: 'discover', pattern: /^\/discover(?:\/([^/]*)\/([^/]*)\/([^/]*))?$/, params: ['transportUrl', 'type', 'catalogId'] },
    { name: 'live', pattern: /^\/live$/, params: [] },
    { name: 'library', pattern: /^\/library(?:\/([^/]*))?$/, params: ['type'] },
    { name: 'settings', pattern: /^\/settings$/, params: [] },
    { name: 'intro', pattern: /^\/intro$/, params: [] },
    { name: 'addons', pattern: /^\/addons$/, params: [] },
    { name: 'stats', pattern: /^\/stats$/, params: [] },
    { name: 'detail', pattern: /^\/(?:metadetails|detail)\/([^/]+)\/([^/]+)(?:\/([^/]*))?$/, params: ['type', 'id', 'videoId'] },
    { name: 'player', pattern: /^\/player\/([^/]+)(?:\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*))?$/, params: ['stream', 'streamTransportUrl', 'metaTransportUrl', 'type', 'id', 'videoId'] },
];

// The screens reached from the side bar: they keep the bar on screen.
export const MAIN_ROUTES = ['search', 'home', 'discover', 'live', 'library', 'addons', 'settings'];

const parseQuery = (text) => {
    const query = {};
    (text || '').split('&').forEach((pair) => {
        if (pair.length === 0) return;
        const [name, value = ''] = pair.split('=');
        try {
            query[decodeURIComponent(name)] = decodeURIComponent(value.replace(/\+/g, ' '));
        } catch (error) {
            query[name] = value;
        }
    });
    return query;
};

export const parse = (hash) => {
    const [path, search] = (hash || '').replace(/^#/, '').split('?');
    for (const route of ROUTES) {
        const match = route.pattern.exec(path);
        if (match) {
            const params = {};
            route.params.forEach((name, index) => {
                const value = match[index + 1];
                params[name] = typeof value === 'string' && value.length > 0 ? decodeURIComponent(value) : null;
            });
            return { name: route.name, params, path, query: parseQuery(search) };
        }
    }
    return { name: 'home', params: {}, path, query: parseQuery(search) };
};

export const useRoute = () => {
    const [route, setRoute] = useState(() => parse(window.location.hash));
    useEffect(() => {
        const onChange = () => setRoute(parse(window.location.hash));
        window.addEventListener('hashchange', onChange);
        return () => window.removeEventListener('hashchange', onChange);
    }, []);
    return route;
};

export const go = (href) => {
    if (typeof href === 'string' && href.length > 0) window.location.hash = href.replace(/^#/, '');
};

// Same as go, without a new history entry (filters, a new search).
export const replace = (href) => {
    if (typeof href === 'string' && href.length > 0) window.location.replace(`#${href.replace(/^#/, '')}`);
};
