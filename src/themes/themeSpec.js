// Copyright (C) 2017-2026 Smart code 203358507

// Fork themes: a JSON file (built in, or loaded from a link) that sets colors,
// font, background, card corners and the watch-party theater on top of one of
// Stremio's themes. Format in docs/temas.md. Every value is checked here, so a
// theme from a link can only ever produce plain CSS custom properties.

const BASE_THEMES = ['blueberry', 'lime', 'night', 'ocean', 'paper', 'vulcano'];

// Stremio's theme variables, plus the ones this fork reads.
const COLOR_KEYS = [
    'background-color-primary', 'background-color-secondary',
    'foreground-color-primary', 'foreground-color-secondary',
    'surface-background-color', 'overlay-background-color',
    'modal-background-color', 'modal-backdrop-color', 'drop-shadow-color',
    'accent-background-color', 'accent-foreground-color',
    'action-background-color', 'action-foreground-color',
    'notice-color', 'filters-color', 'success-color', 'warning-color', 'danger-color',
];
const THEATER_KEYS = { curtain: 'theater-curtain-color', seat: 'theater-seat-color', stage: 'theater-stage-color' };

// Animated pictures drawn by the app (src/themes/scenes). A theme picks one by
// name; a theme from a link can use them too, but cannot bring its own code.
const SCENES = ['vila-da-folha'];
const SCENE_ATTRIBUTE = 'data-theme-scene';

const URL_PREFIX = 'url:';
const MAX_NAME = 40;

const COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([0-9.,%\s/deg]{1,60}\)|transparent|black|white)$/i;
const LENGTH = /^(0|\d{1,2}(\.\d{1,3})?(rem|px|%))$/;
const FONT_FAMILY = /^[A-Za-z0-9 -]{1,40}$/;
const GOOGLE_FONT = /^[A-Za-z0-9 +:;@,.]{1,100}$/;
const ID = /^[a-z0-9-]{1,40}$/;

class ThemeError extends Error {}

const color = (value, key) => {
    if (typeof value !== 'string' || !COLOR.test(value.trim())) throw new ThemeError(`invalid color for ${key}`);
    return value.trim();
};

const httpsUrl = (value) => {
    let url;
    try {
        url = new URL(value);
    } catch {
        throw new ThemeError('invalid link');
    }
    if (url.protocol !== 'https:') throw new ThemeError('only https links');
    return url.href;
};

// Validated theme: { id, name, scheme, base, variables, font, background, scene }.
const parseTheme = (json, { id: forcedId } = {}) => {
    if (json === null || typeof json !== 'object' || Array.isArray(json)) throw new ThemeError('not a theme');
    const name = typeof json.name === 'string' && json.name.trim().length > 0 ? json.name.trim().slice(0, MAX_NAME) : null;
    if (name === null) throw new ThemeError('missing name');
    const id = forcedId ?? json.id;
    if (typeof id !== 'string' || !(id.startsWith(URL_PREFIX) || ID.test(id))) throw new ThemeError('invalid id');
    const scheme = json.scheme === 'light' ? 'light' : 'dark';
    const base = BASE_THEMES.includes(json.base) ? json.base : scheme === 'light' ? 'paper' : 'night';

    /** @type {Record<string, string>} */
    const variables = {};
    const colors = json.colors ?? {};
    if (typeof colors !== 'object') throw new ThemeError('colors must be an object');
    for (const [key, value] of Object.entries(colors)) {
        if (!COLOR_KEYS.includes(key)) throw new ThemeError(`unknown color ${key}`);
        variables[key] = color(value, key);
    }
    const theater = json.theater ?? {};
    for (const [key, value] of Object.entries(theater)) {
        if (!THEATER_KEYS[key]) throw new ThemeError(`unknown theater color ${key}`);
        variables[THEATER_KEYS[key]] = color(value, key);
    }
    if (json.cards?.radius !== undefined) {
        if (typeof json.cards.radius !== 'string' || !LENGTH.test(json.cards.radius)) throw new ThemeError('invalid card radius');
        variables['border-radius'] = json.cards.radius;
    }

    let font = null;
    if (json.font !== undefined) {
        const { family, google } = json.font;
        if (typeof family !== 'string' || !FONT_FAMILY.test(family)) throw new ThemeError('invalid font family');
        if (google !== undefined && (typeof google !== 'string' || !GOOGLE_FONT.test(google))) throw new ThemeError('invalid google font');
        font = { family, google: google ?? null };
    }

    let background = null;
    if (json.background !== undefined) {
        const { image, dim } = json.background;
        if (typeof image !== 'string') throw new ThemeError('background needs an image link');
        const shade = dim === undefined ? 0.6 : Number(dim);
        if (!Number.isFinite(shade) || shade < 0 || shade > 1) throw new ThemeError('background dim goes from 0 to 1');
        background = { image: httpsUrl(image), dim: shade };
    }

    let scene = null;
    if (json.scene !== undefined) {
        if (!SCENES.includes(json.scene)) throw new ThemeError(`unknown scene ${json.scene}`);
        scene = json.scene;
    }

    return { id, name, scheme, base, variables, font, background, scene };
};

// The :root rule this fork's theme adds after Stremio's.
const themeCss = (theme) => {
    const lines = Object.entries(theme.variables).map(([key, value]) => `--${key}: ${value};`);
    if (theme.font !== null) lines.push(`--app-font-family: '${theme.font.family}';`);
    if (theme.background !== null) {
        const url = theme.background.image.replace(/["\\\n\r]/g, encodeURIComponent);
        lines.push(`--app-background-image: linear-gradient(rgba(0, 0, 0, ${theme.background.dim}), rgba(0, 0, 0, ${theme.background.dim})), url("${url}");`);
    }
    return lines.length > 0 ? `:root { ${lines.join(' ')} }` : '';
};

const googleFontHref = (font) => font?.google ? `https://fonts.googleapis.com/css2?family=${font.google.replace(/ /g, '+')}&display=swap` : null;

const isUrlTheme = (id) => typeof id === 'string' && id.startsWith(URL_PREFIX);
const urlThemeId = (link) => URL_PREFIX + httpsUrl(link.trim());
const urlOfTheme = (id) => id.slice(URL_PREFIX.length);

module.exports = { BASE_THEMES, COLOR_KEYS, SCENES, SCENE_ATTRIBUTE, ThemeError, parseTheme, themeCss, googleFontHref, isUrlTheme, urlThemeId, urlOfTheme };
