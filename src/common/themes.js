// Themes, as in the web fork: Stremio's six (@stremio/themes, same colours),
// the fork's own (Cinema, AMOLED, Shinobi, Vila da Folha, Código) and themes
// from a link (docs/temas.md in stremio-web). The chosen id is the account's
// `interfaceTheme`, the same field the web app uses, so the theme follows the
// account; this TV keeps a copy for a fast start.
//
// A theme speaks the web's colour names (background-color-primary...); this
// file turns them into the TV app's variables (--bg, --text, --focus-fill...).
import stremioThemes from '../themes/stremioThemes';
import forkThemeFiles from '../themes/forkThemes';
import seasonalThemes from '../themes/seasonalThemes';
import { seasonalId } from '../themes/season';
import { parseTheme, isUrlTheme, urlOfTheme, urlThemeId, SCENE_ATTRIBUTE } from '../themes/themeSpec';

const KEY = 'tv.theme';
const LINKS_KEY = 'themes.links';
const MOTION_KEY = 'tv.themeMotion';
const FONT_STACK = "'SamsungOne', 'LG Smart UI', Roboto, 'Segoe UI', Helvetica, Arial, sans-serif";

// This app's own look before themes came from the web: the first entry.
const TV_DEFAULT = {
    id: 'stremio-tv',
    name: 'Stremio TV',
    scheme: 'dark',
    font: null,
    background: null,
    scene: null,
    variables: {
        'background-color-primary': 'rgb(20, 19, 32)',
        'background-color-secondary': 'rgb(20, 19, 32)',
        'foreground-color-primary': 'rgb(255, 255, 255)',
        'foreground-color-secondary': 'rgba(255, 255, 255, 0.62)',
        'surface-background-color': 'rgba(255, 255, 255, 0.06)',
        'modal-background-color': 'rgb(11, 11, 20)',
        'accent-background-color': 'rgb(139, 92, 246)',
        'accent-foreground-color': 'rgb(255, 255, 255)',
        'action-background-color': 'rgb(139, 92, 246)',
        'action-foreground-color': 'rgb(255, 255, 255)',
    },
};

const baseOf = (id) => stremioThemes.find((theme) => theme.id === id) || stremioThemes.find((theme) => theme.id === 'night');

// A fork theme (or one from a link) on top of the Stremio theme it names.
const fromSpec = (spec) => ({
    id: spec.id,
    name: spec.name,
    scheme: spec.scheme,
    variables: { ...baseOf(spec.base).variables, ...spec.variables },
    font: spec.font,
    background: spec.background,
    scene: spec.scene,
});

export const THEMES = [TV_DEFAULT]
    .concat(stremioThemes.map((theme) => ({ ...theme, font: null, background: null, scene: null })))
    .concat(forkThemeFiles.map((json) => fromSpec(parseTheme(json))));

// Stremio's seasonal themes, with lights and drawings (themes/SeasonalScene.js).
const SEASONAL = seasonalThemes.map((theme) => ({ ...theme, font: null, background: null, scene: null, seasonal: true }));
const ALL_THEMES = THEMES.concat(SEASONAL);

// The themes to choose from: a seasonal one only in its season, or while chosen.
export const themeChoices = (selected, date = new Date()) => SEASONAL
    .filter((theme) => theme.id === selected.id || theme.id === seasonalId(date))
    .concat(THEMES, isUrlTheme(selected.id) ? [selected] : []);

// With no theme chosen: the one in season, or this app's own look.
const automaticTheme = (date = new Date()) => SEASONAL.find((theme) => theme.id === seasonalId(date)) || TV_DEFAULT;

// ---- colours -------------------------------------------------------------

const NAMED = { black: [0, 0, 0, 1], white: [255, 255, 255, 1], transparent: [0, 0, 0, 0] };

const hslToRgb = (h, s, l) => {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
};

// [r, g, b, a] from any colour a theme may use.
export const parseColor = (value) => {
    const text = String(value || '').trim().toLowerCase();
    if (NAMED[text]) return NAMED[text];
    const hex = /^#([0-9a-f]{3,8})$/.exec(text);
    if (hex) {
        let digits = hex[1];
        if (digits.length <= 4) digits = digits.split('').map((digit) => digit + digit).join('');
        const number = (index) => parseInt(digits.slice(index, index + 2), 16);
        return [number(0), number(2), number(4), digits.length === 8 ? number(6) / 255 : 1];
    }
    const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(text);
    if (fn) {
        const parts = fn[2].split(/[\s,/]+/).filter(Boolean).map((part) => (part.endsWith('%') ? Number(part.slice(0, -1)) / 100 : parseFloat(part)));
        const alpha = parts.length > 3 ? parts[3] : 1;
        if (fn[1].startsWith('hsl')) {
            const [r, g, b] = hslToRgb(parts[0], parts[1], parts[2]);
            return [r, g, b, alpha];
        }
        return [parts[0], parts[1], parts[2], alpha];
    }
    return [0, 0, 0, 1];
};

// `top` drawn over the opaque `bottom`.
const over = (top, bottom) => [0, 1, 2].map((i) => Math.round(top[i] * top[3] + bottom[i] * (1 - top[3])));
const mix = (a, b, amount) => [0, 1, 2].map((i) => Math.round(a[i] * (1 - amount) + b[i] * amount));
const triplet = (rgb) => `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;

// The TV app's variables for a theme.
export const themeVariables = (theme) => {
    const v = theme.variables;
    const light = theme.scheme === 'light';
    const bg1 = over(parseColor(v['background-color-primary']), [0, 0, 0]);
    const bg2 = over(parseColor(v['background-color-secondary'] || v['background-color-primary']), [0, 0, 0]);
    // One colour behind fades and masks: the middle of the gradient.
    const bg = mix(bg1, bg2, 0.5);
    const fgRgb = parseColor(v['foreground-color-primary']).slice(0, 3).map(Math.round);
    const surface = parseColor(v['surface-background-color'] || 'rgba(255, 255, 255, 0.05)');
    // Cards need to stand out from the page more than the web's surface does.
    const raised = over(surface, over([fgRgb[0], fgRgb[1], fgRgb[2], light ? 0.06 : 0.07], bg));
    const rail = light ? mix(bg2, [0, 0, 0], 0.04) : mix(bg1, [0, 0, 0], 0.3);
    const modal = over(parseColor(v['modal-background-color'] || v['background-color-primary']), bg);
    const accent = over(parseColor(v['accent-background-color']), bg);
    const accentText = over(parseColor(v['accent-foreground-color'] || 'white'), accent);
    const action = over(parseColor(v['action-background-color'] || v['accent-background-color']), bg);
    const actionText = over(parseColor(v['action-foreground-color'] || 'white'), action);
    const theater = (key, fallback) => v[key] || fallback;
    return {
        '--bg-rgb': triplet(bg),
        '--bg': `rgb(${triplet(bg)})`,
        '--bg-gradient': `linear-gradient(41deg, rgb(${triplet(bg1)}) 0%, rgb(${triplet(bg2)}) 100%)`,
        '--bg-raised': `rgb(${triplet(raised)})`,
        '--bg-rail': `rgb(${triplet(rail)})`,
        '--overlay-rgb': triplet(modal),
        '--bg-overlay': `rgba(${triplet(modal)}, 0.94)`,
        '--fg-rgb': triplet(fgRgb),
        '--text': `rgb(${triplet(fgRgb)})`,
        '--text-dim': `rgba(${triplet(fgRgb)}, 0.62)`,
        '--text-faint': `rgba(${triplet(fgRgb)}, 0.38)`,
        '--chip': `rgba(${triplet(fgRgb)}, 0.1)`,
        '--accent-rgb': triplet(accent),
        '--accent': `rgb(${triplet(accent)})`,
        '--accent-text': `rgb(${triplet(accentText)})`,
        '--action': `rgb(${triplet(action)})`,
        '--action-text': `rgb(${triplet(actionText)})`,
        // Focus: white on dark themes, the text colour on light ones.
        '--focus-fill': light ? `rgb(${triplet(fgRgb)})` : '#ffffff',
        '--focus-text': light ? `rgb(${triplet(bg2)})` : '#111111',
        '--focus-ring': light ? `rgba(${triplet(fgRgb)}, 0.9)` : 'hsla(0, 0%, 100%, 0.92)',
        '--card-radius': v['border-radius'] || '0.6rem',
        '--theater-curtain': theater('theater-curtain-color', '#5b1a2a'),
        '--theater-seat': theater('theater-seat-color', '#6b1f33'),
        '--theater-stage': theater('theater-stage-color', '#070407'),
        '--app-font': theme.font ? `'${theme.font.family}', ${FONT_STACK}` : FONT_STACK,
        '--app-background-image': theme.background ?
            `linear-gradient(rgba(0, 0, 0, ${theme.background.dim}), rgba(0, 0, 0, ${theme.background.dim})), url("${theme.background.image.replace(/["\\\n\r]/g, encodeURIComponent)}")`
            :
            'none',
    };
};

// ---- link themes ---------------------------------------------------------

const readLinks = () => {
    try {
        return JSON.parse(window.localStorage.getItem(LINKS_KEY) || '{}') || {};
    } catch (error) {
        return {};
    }
};

const cachedLinkTheme = (id) => {
    const json = readLinks()[id];
    if (!json) return null;
    try {
        return fromSpec(parseTheme(json, { id }));
    } catch (error) {
        return null;
    }
};

// Fetches and checks a theme from a link; rejects with the reason.
export const loadLinkTheme = (link) => {
    let id;
    try {
        id = isUrlTheme(link) ? link : urlThemeId(link);
    } catch (error) {
        return Promise.reject(error);
    }
    return fetch(urlOfTheme(id))
        .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        })
        .then((json) => {
            const theme = fromSpec(parseTheme(json, { id }));
            try {
                window.localStorage.setItem(LINKS_KEY, JSON.stringify({ ...readLinks(), [id]: json }));
            } catch (error) {
                // storage full: the theme still applies
            }
            return theme;
        });
};

// ---- applying ------------------------------------------------------------

export const themeById = (id) => {
    if (isUrlTheme(id)) return cachedLinkTheme(id) || THEMES[0];
    return ALL_THEMES.find((theme) => theme.id === id) || THEMES[0];
};

const listeners = [];
let current = THEMES[0];

export const currentTheme = () => current;

const savedId = () => {
    try {
        return window.localStorage.getItem(KEY);
    } catch (error) {
        return null;
    }
};

export const savedTheme = () => {
    const id = savedId();
    return id ? themeById(id) : automaticTheme();
};

// Moving theme scenes (Vila da Folha): off by default, they cost frames on a TV.
export const themeMotion = () => {
    try {
        return window.localStorage.getItem(MOTION_KEY) === 'on';
    } catch (error) {
        return false;
    }
};

export const setThemeMotion = (on) => {
    try {
        window.localStorage.setItem(MOTION_KEY, on ? 'on' : 'off');
    } catch (error) {
        // storage unavailable
    }
    listeners.forEach((listener) => listener(current));
};

export const applyTheme = (theme) => {
    current = theme;
    const root = document.documentElement;
    const variables = themeVariables(theme);
    Object.keys(variables).forEach((name) => root.style.setProperty(name, variables[name]));
    if (theme.scene) root.setAttribute(SCENE_ATTRIBUTE, theme.scene);
    else root.removeAttribute(SCENE_ATTRIBUTE);
    if (theme.seasonal) root.setAttribute('data-seasonal', '');
    else root.removeAttribute('data-seasonal');
    root.setAttribute('data-theme-scheme', theme.scheme);
};

const remember = (theme) => {
    try {
        window.localStorage.setItem(KEY, theme.id);
    } catch (error) {
        // storage unavailable: applies until the app closes
    }
};

// Applies a theme here; `toAccount` also saves it in the account
// (interfaceTheme), so the web app and other devices follow.
export const setTheme = (id, { toAccount = true } = {}) => {
    const apply = (theme) => {
        remember(theme);
        applyTheme(theme);
        listeners.forEach((listener) => listener(theme));
        if (toAccount && window.core) {
            window.core.getState('ctx').then((ctx) => {
                const settings = ctx && ctx.profile ? ctx.profile.settings : null;
                // This app's own look goes by its name too: with no theme, the season's comes back.
                if (!settings || settings.interfaceTheme === theme.id) return;
                window.core.dispatch({ action: 'Ctx', args: { action: 'UpdateSettings', args: { ...settings, interfaceTheme: theme.id } } });
            }).catch(() => null);
        }
        return theme;
    };
    if (isUrlTheme(id) && !cachedLinkTheme(id)) return loadLinkTheme(id).then(apply);
    return Promise.resolve(apply(themeById(id)));
};

// The account's theme (chosen on another device): applied when it differs.
export const followAccountTheme = (interfaceTheme) => {
    if (!interfaceTheme) {
        // An account without a theme yet takes the one this TV already had.
        const saved = savedId();
        if (saved && saved !== TV_DEFAULT.id) {
            setTheme(saved);
            return;
        }
        // None was chosen: the season's, not remembered, so it leaves with the season.
        try {
            window.localStorage.removeItem(KEY);
        } catch (error) {
            // storage unavailable
        }
        const theme = automaticTheme();
        if (theme.id === current.id) return;
        applyTheme(theme);
        listeners.forEach((listener) => listener(theme));
        return;
    }
    const id = interfaceTheme;
    if (id === current.id) return;
    if (isUrlTheme(id)) {
        loadLinkTheme(id).then((theme) => setTheme(theme.id, { toAccount: false })).catch(() => null);
        return;
    }
    if (ALL_THEMES.some((theme) => theme.id === id)) setTheme(id, { toAccount: false });
};

export const onThemeChange = (listener) => {
    listeners.push(listener);
    return () => listeners.splice(listeners.indexOf(listener), 1);
};
