import { voiceState, searchHash, registerVoice } from '../src/common/voice';

describe('Samsung voice', () => {
    it('tells the TV where we are and builds the search', () => {
        expect(voiceState('#/player/abc')).toBe('Player');
        expect(voiceState('#/live')).toBe('List');
        expect(voiceState('#/')).toBe('None');
        expect(searchHash(' Interstellar ')).toBe('#/search?search=Interstellar');
        expect(searchHash('  ')).toBe(null);
    });

    it('does nothing without the API and registers with it', () => {
        expect(registerVoice({ location: { hash: '' } })).toBe(false);
        let callbacks = null;
        const win = { location: { hash: '#/' }, document: {}, webapis: { voiceinteraction: { setCallback: (value) => { callbacks = value; }, listen: () => null, getDataFromSearchTerm: (term) => term } } };
        expect(registerVoice(win)).toBe(true);
        expect(callbacks.onsearch('Dune')).toBe(true);
        expect(win.location.hash).toBe('#/search?search=Dune');
    });
});
