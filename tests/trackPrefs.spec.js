import { bestTrack, isBrazilian, languageScore } from '../src/common/trackPrefs';

describe('track language rules (pt-BR, as in the web)', () => {
    const tracks = [
        { id: 'a', lang: 'por', label: 'Portuguese' },
        { id: 'b', lang: 'bra', label: 'Legenda' },
        { id: 'c', lang: 'eng', label: 'English' },
    ];

    it('knows the Brazilian codes and labels', () => {
        expect(isBrazilian({ lang: 'pb' })).toBe(true);
        expect(isBrazilian({ lang: 'pt-PT', label: 'Brasil' })).toBe(false);
        expect(isBrazilian({ lang: 'por', label: 'Portuguese (BR)' })).toBe(true);
        expect(isBrazilian({ lang: 'por', label: 'Portuguese' })).toBe(false);
    });

    it('prefers Brazilian for any Portuguese', () => {
        expect(bestTrack(tracks, 'por').id).toBe('b');
        expect(bestTrack(tracks, 'pob').id).toBe('b');
    });

    it('takes "Português (Brasil)" by its label', () => {
        expect(languageScore({ lang: 'pob' }, 'por')).toBe(3);
        expect(languageScore({ lang: 'por' }, 'por')).toBe(2);
        expect(languageScore({ lang: 'eng' }, 'por')).toBe(0);
        const labelled = [{ id: 1, lang: 'por', label: 'Português' }, { id: 2, lang: 'por', label: 'Português (Brasil)' }];
        expect(bestTrack(labelled, 'por').id).toBe(2);
    });

    it('respects pt-PT', () => {
        expect(bestTrack(tracks, 'pt-PT').id).toBe('a');
    });

    it('matches other languages exactly', () => {
        expect(bestTrack(tracks, 'eng').id).toBe('c');
        expect(bestTrack(tracks, 'spa')).toBe(null);
        expect(languageScore({ lang: 'ENG' }, 'eng')).toBe(2);
    });
});
