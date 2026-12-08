// Colour themes: the official Stremio palettes (@stremio/themes) mapped to
// this app's variables. Only colours change; kept on this TV (localStorage).
// Colours are rgb triplets so the styles can add alpha: rgba(var(--bg-rgb), 0.6).

const KEY = 'tv.theme';

export const THEMES = [
    { id: 'default', name: 'Stremio TV', bg: '20, 19, 32', raised: '35, 33, 49', rail: '14, 13, 22', overlay: '11, 11, 20', accent: '139, 92, 246', accentText: '255, 255, 255' },
    { id: 'blueberry', name: 'Blueberry', bg: '12, 11, 17', raised: '26, 23, 62', rail: '8, 7, 12', overlay: '15, 13, 32', accent: '123, 91, 245', accentText: '255, 255, 255' },
    { id: 'night', name: 'Night', bg: '12, 11, 17', raised: '29, 27, 37', rail: '8, 7, 12', overlay: '16, 15, 22', accent: '123, 91, 245', accentText: '255, 255, 255' },
    { id: 'ocean', name: 'Ocean', bg: '4, 14, 28', raised: '30, 50, 75', rail: '2, 9, 19', overlay: '8, 16, 29', accent: '91, 127, 245', accentText: '255, 255, 255' },
    { id: 'lime', name: 'Lime', bg: '2, 3, 2', raised: '16, 18, 0', rail: '0, 1, 0', overlay: '21, 23, 19', accent: '209, 246, 0', accentText: '10, 12, 0' },
    { id: 'vulcano', name: 'Vulcano', bg: '8, 3, 2', raised: '32, 8, 8', rail: '5, 2, 1', overlay: '29, 9, 8', accent: '187, 61, 36', accentText: '255, 255, 255' },
];

export const themeById = (id) => THEMES.find((theme) => theme.id === id) || THEMES[0];

export const savedTheme = () => {
    try {
        return themeById(window.localStorage.getItem(KEY));
    } catch (error) {
        return THEMES[0];
    }
};

export const themeVariables = (theme) => ({
    '--bg-rgb': theme.bg,
    '--bg': `rgb(${theme.bg})`,
    '--bg-raised': `rgb(${theme.raised})`,
    '--bg-rail': `rgb(${theme.rail})`,
    '--overlay-rgb': theme.overlay,
    '--bg-overlay': `rgba(${theme.overlay}, 0.92)`,
    '--accent-rgb': theme.accent,
    '--accent': `rgb(${theme.accent})`,
    '--accent-text': `rgb(${theme.accentText})`,
});

const listeners = [];

export const applyTheme = (theme) => {
    const variables = themeVariables(theme);
    Object.keys(variables).forEach((name) => document.documentElement.style.setProperty(name, variables[name]));
};

export const setTheme = (id) => {
    const theme = themeById(id);
    try {
        window.localStorage.setItem(KEY, theme.id);
    } catch (error) {
        // storage unavailable: applies until the app closes
    }
    applyTheme(theme);
    listeners.forEach((listener) => listener(theme));
};

export const onThemeChange = (listener) => {
    listeners.push(listener);
    return () => listeners.splice(listeners.indexOf(listener), 1);
};
