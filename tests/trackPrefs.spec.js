import { languageScore, bestTrack } from '../src/common/trackPrefs';

describe('track preferences', () => {
    it('prefers Brazilian Portuguese for any Portuguese', () => {
        expect(languageScore('pob', 'por')).toBe(3);
        expect(languageScore('por', 'por')).toBe(2);
        expect(languageScore('eng', 'por')).toBe(0);
        const tracks = [{ id: 1, lang: 'por', label: 'Português' }, { id: 2, lang: 'por', label: 'Português (Brasil)' }, { id: 3, lang: 'eng' }];
        expect(bestTrack(tracks, 'por').id).toBe(2);
        expect(bestTrack(tracks, 'eng').id).toBe(3);
        expect(bestTrack(tracks, 'spa')).toBe(null);
    });
});
