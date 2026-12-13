import { languageKey, languageName, menuTracks, languageRows, providerGroups } from '../src/player/subtitleMenu';

const state = {
    subtitlesTracks: [{ id: '2', lang: 'en', label: 'English' }],
    selectedSubtitlesTrackId: null,
    extraSubtitlesTracks: [
        { id: 'HUMAN_EXACT_bsp-1', lang: 'eng', label: 'English · BSPlayer · made for this file', origin: 'Made by people', provider: 'BSPlayer', release: 'Bad.Santa.Unrated.2003.1080p.BluRay.x264-RO4EVA' },
        { id: 'os-1', lang: 'pob', label: 'pob', origin: 'OpenSubtitles v3' },
        { id: 'AUTOSYNC_os-2', lang: 'pt-BR', label: 'pt-BR · sync', origin: 'OpenSubtitles v3' },
        { id: 'HUMAN_yify-1', lang: 'por', label: 'Português (Brasil) · YIFY', origin: 'Made by people', provider: 'YIFY' },
        { id: 'os-3', lang: 'hrv', label: 'hrv', origin: 'OpenSubtitles v3' },
        { id: 'x-1', lang: 'xx', label: 'Mystery', origin: '' },
    ],
    selectedExtraSubtitlesTrackId: 'os-3',
};

describe('subtitles menu', () => {
    it('merges the codes of one language', () => {
        ['pt', 'pt-BR', 'pt_br', 'por', 'pob', 'POB'].forEach((code) => expect(languageKey(code)).toBe('por'));
        expect(languageKey('en')).toBe('eng');
        ['ENG #1 23.976→25', 'ENG #1 ORIGINAL', 'eng (forced)'].forEach((code) => expect(languageKey(code)).toBe('eng'));
        expect(languageKey('pt-BR (forced)')).toBe('por');
        ['PORTUGUESE (BR)', 'Portuguese', 'Português', 'Brazilian Portuguese'].forEach((code) => expect(languageKey(code)).toBe('por'));
        expect(languageKey('English')).toBe('eng');
        expect(languageKey('hrv')).toBe('hrv');
        expect(languageKey('fra')).toBe(languageKey('fre'));
        expect(languageKey('')).toBe('und');
        expect(languageName('por', true)).toBe('Português');
        expect(languageName('eng', false)).toBe('English');
        expect(languageName('xx', true)).toBe('XX');
    });

    it('lists one row per language: the playing one, then the UI language and English', () => {
        const rows = languageRows(menuTracks(state, 'In the file'), true);
        expect(rows.map((row) => [row.key, row.count, row.selected])).toEqual([
            ['hrv', 1, true],
            ['por', 3, false],
            ['eng', 2, false],
            ['xx', 1, false],
        ]);
        expect(languageRows(menuTracks({ ...state, selectedExtraSubtitlesTrackId: null }, ''), false).map((row) => row.key))
            .toEqual(['eng', 'hrv', 'por', 'xx']);
    });

    it('groups one language by provider and drops what the title already says', () => {
        const portuguese = providerGroups(menuTracks(state, 'In the file'), 'por', true);
        expect(portuguese.map((group) => group.provider)).toEqual(['OpenSubtitles v3', 'YIFY']);
        expect(portuguese[0].tracks.map((track) => [track.id, track.short, track.synced])).toEqual([
            ['x:os-1', 'Português 1', false],
            ['x:AUTOSYNC_os-2', 'Português 2', true],
        ]);
        expect(portuguese[1].tracks[0].short).toBe('Português 1');
        expect(providerGroups(menuTracks({ ...state, subtitlesTracks: [], extraSubtitlesTracks: [{ id: 'h', lang: 'eng', label: 'English · SubSource · made for this file', provider: 'SubSource' }] }, ''), 'eng', true)[0].tracks[0].short)
            .toBe('made for this file');
        const english = providerGroups(menuTracks(state, 'In the file'), 'eng', false);
        expect(english.map((group) => group.provider)).toEqual(['In the file', 'BSPlayer']);
        expect(english[1].tracks[0].short).toBe('Bad.Santa.Unrated.2003.1080p.BluRay.x264-RO4EVA');
    });
});
