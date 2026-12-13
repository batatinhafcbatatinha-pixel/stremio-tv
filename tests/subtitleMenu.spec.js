import { languageKey, trackLanguage, preferredLanguage, languageName, menuTracks, languageRows, providerGroups } from '../src/player/subtitleMenu';

const state = {
    subtitlesTracks: [{ id: '2', lang: 'en', label: 'English' }],
    selectedSubtitlesTrackId: null,
    extraSubtitlesTracks: [
        { id: 'AUTOSYNC_HUMAN_EXACT_bsp-1', lang: 'eng', label: 'English · BSPlayer · made for this file · sync', origin: 'Made by people', provider: 'BSPlayer', release: 'Bad.Santa.Unrated.2003.1080p.BluRay.x264-RO4EVA' },
        { id: 'AUTOSYNC_os-1', lang: 'pob', label: 'pob · sync', origin: 'OpenSubtitles v3' },
        { id: 'AUTOSYNC_os-2', lang: 'pt-BR', label: 'pt-BR · sync', origin: 'OpenSubtitles v3' },
        { id: 'AUTOSYNC_HUMAN_yify-1', lang: 'por', label: 'Português (Brasil) · YIFY · sync', origin: 'Made by people', provider: 'YIFY', release: 'Bad Santa 2003 720p BrRip x264 600MB YIFY' },
        { id: 'AUTOSYNC_os-4', lang: 'por', label: 'por · sync', origin: 'OpenSubtitles v3' },
        { id: 'AUTOSYNC_os-3', lang: 'hrv', label: 'hrv · sync', origin: 'OpenSubtitles v3' },
        { id: 'x-1', lang: 'xx', label: 'Mystery', origin: '' },
    ],
    selectedExtraSubtitlesTrackId: 'AUTOSYNC_os-3',
};

describe('subtitles menu', () => {
    it('keeps Brazilian and European Portuguese apart', () => {
        ['pob', 'POB', 'pt-BR', 'pt_br', 'PORTUGUESE (BR)', 'Brazilian Portuguese', 'Português (Brasil)'].forEach((code) => expect(languageKey(code)).toBe('pob'));
        ['pt', 'por', 'pt-PT', 'Portuguese', 'Português'].forEach((code) => expect(languageKey(code)).toBe('por'));
        // Subgen sends "por" with the variant only in the label.
        expect(trackLanguage({ lang: 'por', label: 'Português (Brasil) · OpenSubtitles' })).toBe('pob');
        expect(trackLanguage({ lang: 'por', label: 'Português · BSPlayer' })).toBe('por');
        expect(languageName('pob', true)).toBe('Português (Brasil)');
        expect(languageName('por', true)).toBe('Português (Portugal)');
    });

    it('reads the codes addons send', () => {
        expect(languageKey('en')).toBe('eng');
        ['ENG #1 23.976→25', 'ENG #1 ORIGINAL', 'eng (forced)', 'English'].forEach((code) => expect(languageKey(code)).toBe('eng'));
        expect(languageKey('fra')).toBe(languageKey('fre'));
        expect(languageKey('hrv')).toBe('hrv');
        expect(languageKey('')).toBe('und');
        expect(languageName('eng', false)).toBe('English');
        expect(languageName('xx', true)).toBe('XX');
    });

    it('maps the account language to where the menu opens', () => {
        expect(preferredLanguage('por')).toBe('pob');
        expect(preferredLanguage('pt-pt')).toBe('por');
        expect(preferredLanguage('eng')).toBe('eng');
        expect(preferredLanguage(null)).toBe(null);
    });

    it('lists one row per language: the playing one, then the UI language and English', () => {
        const rows = languageRows(menuTracks(state, 'In the file'), true);
        expect(rows.map((row) => [row.key, row.count, row.selected])).toEqual([
            ['hrv', 1, true],
            ['pob', 3, false],
            ['eng', 2, false],
            ['por', 1, false],
            ['xx', 1, false],
        ]);
        expect(languageRows(menuTracks({ ...state, selectedExtraSubtitlesTrackId: null }, ''), false).map((row) => row.key))
            .toEqual(['eng', 'hrv', 'pob', 'por', 'xx']);
    });

    it('groups one language by provider and drops what the title already says', () => {
        const brazil = providerGroups(menuTracks(state, 'In the file'), 'pob', true);
        expect(brazil.map((group) => group.provider)).toEqual(['OpenSubtitles v3', 'YIFY']);
        expect(brazil[0].tracks.map((track) => [track.id, track.short, track.synced])).toEqual([
            ['x:AUTOSYNC_os-1', 'Português (Brasil) 1', true],
            ['x:AUTOSYNC_os-2', 'Português (Brasil) 2', true],
        ]);
        expect(brazil[1].tracks[0].short).toBe('Bad Santa 2003 720p BrRip x264 600MB YIFY');
        expect(providerGroups(menuTracks(state, ''), 'por', true)[0].tracks.map((track) => track.id)).toEqual(['x:AUTOSYNC_os-4']);
        const english = providerGroups(menuTracks(state, 'In the file'), 'eng', false);
        expect(english.map((group) => group.provider)).toEqual(['In the file', 'BSPlayer']);
        expect(english[1].tracks[0].short).toBe('Bad.Santa.Unrated.2003.1080p.BluRay.x264-RO4EVA');
        const plain = providerGroups(menuTracks({ ...state, subtitlesTracks: [], extraSubtitlesTracks: [{ id: 'h', lang: 'eng', label: 'English · SubSource · made for this file', provider: 'SubSource' }] }, ''), 'eng', true);
        expect(plain[0].tracks[0].short).toBe('made for this file');
    });
});
