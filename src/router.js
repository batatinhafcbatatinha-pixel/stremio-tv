// Hash routes. The core makes deep links in the web app's format
// (#/detail/<type>/<id>[/<videoId>], #/player/...), so the same paths are used.
import { useEffect, useState } from 'react';

const ROUTES = [
    { name: 'home', pattern: /^\/?(?:board)?$/, params: [] },
    { name: 'detail', pattern: /^\/(?:metadetails|detail)\/([^/]+)\/([^/]+)(?:\/([^/]*))?$/, params: ['type', 'id', 'videoId'] },
    { name: 'player', pattern: /^\/player\/([^/]+)(?:\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*))?$/, params: ['stream', 'streamTransportUrl', 'metaTransportUrl', 'type', 'id', 'videoId'] },
];

export const parse = (hash) => {
    const path = (hash || '').replace(/^#/, '').split('?')[0];
    for (const route of ROUTES) {
        const match = route.pattern.exec(path);
        if (match) {
            const params = {};
            route.params.forEach((name, index) => {
                const value = match[index + 1];
                params[name] = typeof value === 'string' && value.length > 0 ? decodeURIComponent(value) : null;
            });
            return { name: route.name, params, path };
        }
    }
    return { name: 'home', params: {}, path };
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
