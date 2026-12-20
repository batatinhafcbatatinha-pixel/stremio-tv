const { automaticSubtitle, languageRank, saveSecondary, readSecondary } = require('../src/player/subtitlePriority');

test('configured language wins over embedded English and an earlier cached language', () => {
    const internal = [{ id: 'e', lang: 'eng' }];
    const external = [{ id: 'CACHED_other', lang: 'fra' }, { id: 'UNVERIFIED_a', lang: 'pob' }];
    expect(automaticSubtitle(internal, external, 'por', 'eng').id).toBe('UNVERIFIED_a');
    external.push({ id: 'AUTOSYNC_a', lang: 'pob' });
    expect(automaticSubtitle(internal, external, 'por', 'eng').id).toBe('AUTOSYNC_a');
    expect(automaticSubtitle(internal, [], 'por', 'eng').id).toBe('e');
    expect(automaticSubtitle(internal, [], 'por', null)).toBeNull();
    expect(languageRank({ lang: 'pt-PT' }, 'por', 'eng')).toBe(0);
});

test('second language is optional and can be cleared', () => {
    saveSecondary('eng');
    expect(readSecondary()).toBe('eng');
    saveSecondary(null);
    expect(readSecondary()).toBeNull();
});
