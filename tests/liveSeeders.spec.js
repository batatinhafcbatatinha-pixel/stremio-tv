const { countSeeders, withLiveSeeders } = require('../src/common/sourceIntelligence/liveSeeders');
const { analyzeAll, sortAnalyzed, chipsFor } = require('../src/common/sourceIntelligence/rank');
const { detectCapabilities } = require('../src/common/sourceIntelligence/capabilities');

const reply = (value, ok = true) => jest.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(value) }));
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);

describe('seeders counted now', () => {
    it('asks once for each torrent, and again after a while', async () => {
        let clock = 0;
        const request = reply({ [A]: 7 });
        const count = (hashes) => countSeeders('http://127.0.0.1:11470/', hashes, { now: () => clock, request });
        expect(await count([A.toUpperCase(), A, B])).toEqual({ [A]: 7 });
        expect(request.mock.calls[0][0]).toBe('http://127.0.0.1:11470/seeders');
        expect(JSON.parse(request.mock.calls[0][1].body)).toEqual([A, B]);
        await count([A, B]);
        expect(request).toHaveBeenCalledTimes(1);
        clock = 6 * 60 * 1000;
        await count([A, B]);
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('keeps the addon numbers with a server that does not count', async () => {
        expect(await countSeeders('http://pc:11470', [C], { request: reply(null, false) })).toEqual({});
        expect(await countSeeders('http://pc:11470', ['d'.repeat(40)], { request: () => Promise.reject(new Error('offline')) })).toEqual({});
    });

    it('sorts and labels by them, over what the addon lists', () => {
        const stream = (infoHash, seeders) => ({ infoHash, name: '1080p', description: `Film 1080p\n👤 ${seeders} 💾 2 GB` });
        const analyzed = withLiveSeeders(analyzeAll([stream(A, 90), stream(B, 50), stream(C, 10)], detectCapabilities()), { [A]: 1, [C]: 60 });
        const sorted = sortAnalyzed(analyzed, 'seeders');
        expect(sorted.map((item) => item.stream.infoHash)).toEqual([C, B, A]);
        expect(chipsFor(sorted[0]).map((chip) => chip.label)).toContain('👤 60');
    });
});
