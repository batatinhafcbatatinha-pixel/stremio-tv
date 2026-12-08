const { parseTheme, themeCss, googleFontHref, isUrlTheme, urlThemeId, urlOfTheme } = require('../src/themes/themeSpec');
const forkThemes = require('../src/themes/forkThemes');

describe('fork themes', () => {
    it('ships valid themes with unique ids', () => {
        const ids = forkThemes.map((json) => parseTheme(json).id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids).toEqual(expect.arrayContaining(['cinema', 'amoled', 'shinobi', 'codigo']));
    });

    it('turns a theme into CSS variables', () => {
        const theme = parseTheme({
            id: 'teste', name: 'Teste', scheme: 'light', base: 'paper',
            colors: { 'accent-background-color': 'rgb(10 20 30)' },
            theater: { curtain: '#800000' },
            cards: { radius: '0.25rem' },
            font: { family: 'Kanit', google: 'Kanit:wght@400;600' },
            background: { image: 'https://example.com/bg.jpg', dim: 0.5 },
        });
        expect(theme.scheme).toBe('light');
        const css = themeCss(theme);
        expect(css).toContain('--accent-background-color: rgb(10 20 30);');
        expect(css).toContain('--theater-curtain-color: #800000;');
        expect(css).toContain('--border-radius: 0.25rem;');
        expect(css).toContain("--app-font-family: 'Kanit';");
        expect(css).toContain('url("https://example.com/bg.jpg")');
        expect(googleFontHref(theme.font)).toBe('https://fonts.googleapis.com/css2?family=Kanit:wght@400;600&display=swap');
    });

    it('falls back to a Stremio base theme that matches the scheme', () => {
        expect(parseTheme({ id: 'a', name: 'A' }).base).toBe('night');
        expect(parseTheme({ id: 'a', name: 'A', scheme: 'light', base: 'nope' }).base).toBe('paper');
    });

    it('refuses anything that is not a plain value', () => {
        const bad = [
            null,
            { id: 'a' },
            { id: 'A B', name: 'x' },
            { id: 'a', name: 'x', colors: { 'accent-background-color': 'red; } body { display: none' } },
            { id: 'a', name: 'x', colors: { 'accent-background-color': 'url(https://evil)' } },
            { id: 'a', name: 'x', colors: { 'not-a-key': '#fff' } },
            { id: 'a', name: 'x', cards: { radius: '1rem; color: red' } },
            { id: 'a', name: 'x', font: { family: "x'; } *{" } },
            { id: 'a', name: 'x', background: { image: 'http://insecure/bg.jpg' } },
            { id: 'a', name: 'x', background: { image: 'javascript:alert(1)' } },
            { id: 'a', name: 'x', background: { image: 'https://ok/bg.jpg', dim: 3 } },
        ];
        for (const json of bad) expect(() => parseTheme(json)).toThrow();
    });

    it('escapes quotes in a background link', () => {
        const theme = parseTheme({ id: 'a', name: 'x', background: { image: 'https://ok.com/a".jpg' } });
        expect(themeCss(theme)).not.toMatch(/a"\.jpg/);
    });

    it('keeps link themes as profile ids', () => {
        const id = urlThemeId(' https://example.com/t.json ');
        expect(id).toBe('url:https://example.com/t.json');
        expect(isUrlTheme(id)).toBe(true);
        expect(isUrlTheme('night')).toBe(false);
        expect(urlOfTheme(id)).toBe('https://example.com/t.json');
        expect(() => urlThemeId('http://example.com/t.json')).toThrow();
        expect(parseTheme({ name: 'Link' }, { id }).id).toBe(id);
    });

    it('takes only the scenes the app draws', () => {
        expect(parseTheme({ id: 'a', name: 'x', scene: 'vila-da-folha' }).scene).toBe('vila-da-folha');
        expect(parseTheme({ id: 'a', name: 'x' }).scene).toBeNull();
        expect(() => parseTheme({ id: 'a', name: 'x', scene: 'https://evil.example/x.js' })).toThrow();
    });
});
