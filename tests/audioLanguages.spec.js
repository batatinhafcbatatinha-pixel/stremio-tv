const { audioLanguages, ownPortugueseSubs, dubbedFirst, portugueseOnly } = require('../src/common/sourceIntelligence/audioLanguages');
const { originalLanguage } = require('../src/common/sourceIntelligence/originalLanguage');
const { hasPortugueseSubtitles } = require('../src/common/portugueseSubtitles');

// As Torrentio wrote them for Jumanji, Dune and Breaking Bad.
const stream = (title, name = 'Torrentio\n1080p') => ({ name, title, infoHash: 'a'.repeat(40) });
const heard = (title, original = 'en') => audioLanguages(stream(title), original);

describe('languages a source is heard in', () => {
    it('reads the flags of the audio', () => {
        expect(heard('Jumanji FRENCH DVDRIP 1996\n👤 33 💾 696.49 MB ⚙️ Torrent9\n🇫🇷')).toEqual(['fr']);
        expect(heard('Jumanji (1995) BDrip 720p Dublado dat2014\n👤 4 💾 869.1 MB ⚙️ BluDV\n🇬🇧 / 🇵🇹')).toEqual(['pt-BR', 'en']);
        expect(heard('Jumanji (BDrip 1080p ENG-ITA-GER-SPA ) MultiSub x264\n👤 5\nMulti Subs / 🇬🇧 / 🇮🇹 / 🇪🇸 / 🇩🇪')).toEqual(['en', 'it', 'es', 'de']);
        expect(heard('Filme 2020 PT-PT 1080p\n👤 5\n🇵🇹')).toEqual(['pt-PT']);
        expect(heard('Film [2021] BDRip\n👤 5\n🇷🇺 / 🇧🇬')).toEqual(['ru', 'BG']);
    });

    it('takes many flags for subtitles, and a release that says nothing for the original', () => {
        const many = 'Jumanji (1995) (1080p BluRay x265) [WeSLeY]\n👤 10\n🇬🇧 / 🇯🇵 / 🇷🇺 / 🇮🇹 / 🇵🇹 / 🇪🇸 / 🇰🇷';
        expect(heard(many)).toEqual(['en']);
        expect(ownPortugueseSubs(stream(many))).toBe(true);
        expect(heard('Dune.2021.1080p.BluRay.x264-GRP\n👤 5')).toEqual(['en']);
        expect(heard('Parasite.2019.1080p.BluRay.x264-GRP\n👤 5', 'ko')).toEqual(['ko']);
        expect(heard('Dune.2021.1080p.BluRay.x264-GRP\n👤 5', null)).toEqual([]);
        expect(heard('Дюна / Dune [2021 WEB-DLRip]\n👤 66')).toEqual(['ru']);
        expect(heard('Дюна [2021 WEB-DLRip]\n👤 66', null)).toEqual(['ru']);
    });

    it('adds the original to a dual', () => {
        expect(heard('Jumanji.1995.1080P-Dual-Lat\n👤 3 ⚙️ Cinecalidad\nDual Audio / 🇲🇽')).toEqual(['en', 'es-MX']);
        expect(heard('Dune.2021.MULTi.1080p.BluRay\n👤 120\nMulti Audio / 🇫🇷')).toEqual(['en', 'fr']);
        expect(heard('Filme.2020.Dublado.Dual.Áudio.1080p\n👤 3')).toEqual(['pt-BR', 'en']);
    });

    it('does not take subtitles for audio', () => {
        expect(heard('Filme 2020 1080p Legendado\n👤 3\n🇧🇷')).toEqual(['en']);
        expect(ownPortugueseSubs(stream('Filme 2020 1080p Legendado'))).toBe(true);
        expect(ownPortugueseSubs(stream('Film 2020 1080p Subs: eng, por'))).toBe(true);
        expect(ownPortugueseSubs(stream('Film.2020.1080p.BluRay'))).toBe(false);
        expect(heard('Film 2020 1080p Sub ITA ENG')).toEqual(['en']);
        expect(audioLanguages({ name: 'WatchHub', externalUrl: 'https://x' }, 'en')).toEqual([]);
    });

    it('puts the dubbed first and hides what nobody at home would follow', () => {
        const entry = (id, audio, source = 'bluray', title = 'x') => ({ id, audio, stream: stream(title), item: { facts: { source } } });
        const list = [entry(1, ['en']), entry(2, ['pt-BR'], 'cam'), entry(3, ['pt-BR', 'en']), entry(4, ['fr'], 'web', 'Legendado'), entry(5, ['pt-BR'])];
        expect(dubbedFirst(list).map(({ id }) => id)).toEqual([3, 5, 1, 2, 4]);
        expect(portugueseOnly(list, false).map(({ id }) => id)).toEqual([2, 3, 4, 5]);
        expect(portugueseOnly(list, true)).toEqual(list);
        expect(portugueseOnly(list, null)).toEqual(list);
    });

    it('asks Wikidata for the original language once, then for the country', async () => {
        const claim = (id) => ({ mainsnak: { datavalue: { value: { id } } } });
        const request = jest.fn((url) => Promise.resolve({ ok: true, json: () => Promise.resolve(
            /list=search/.test(url) ? { query: { search: [{ title: 'Q1079' }] } } : /P364/.test(url) ? { claims: {} } : { claims: { P495: [claim('Q30')] } }) }));
        expect(await originalLanguage('tt0903747', request)).toBe('en');
        expect(await originalLanguage('tt0903747', request)).toBe('en');
        expect(request).toHaveBeenCalledTimes(3);
        expect(await originalLanguage('kitsu:1', request)).toBe(null);
    });

    it('asks the subtitle addons for Portuguese', async () => {
        const addons = [{ transportUrl: 'https://s/manifest.json', manifest: { types: ['movie'], resources: ['subtitles'], idPrefixes: ['tt'] } }, { transportUrl: 'https://t/manifest.json', manifest: { types: ['movie'], resources: ['stream'] } }];
        const answer = (langs) => jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ subtitles: langs.map((lang) => ({ lang })) }) }));
        const yes = answer(['eng', 'pob']);
        expect(await hasPortugueseSubtitles(addons, 'movie', 'tt1', yes)).toBe(true);
        expect(yes.mock.calls).toEqual([['https://s/subtitles/movie/tt1.json']]);
        expect(await hasPortugueseSubtitles(addons, 'movie', 'tt2', answer(['eng', 'pol']))).toBe(false);
        expect(await hasPortugueseSubtitles(addons, 'movie', 'tt3', () => Promise.reject(new Error('x')))).toBe(null);
    });
});
