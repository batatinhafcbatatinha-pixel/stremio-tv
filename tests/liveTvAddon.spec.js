import { liveTvAddonUrl, shouldOfferLiveTv, LIVE_TV_ADDON_ID } from '../src/common/liveTvAddon';

describe('live TV addon (installed once from the server PC)', () => {
    it('is next to a PC server, not the TV own server', () => {
        expect(liveTvAddonUrl('http://192.168.15.3:11470/', null)).toBe('http://192.168.15.3:7862/manifest.json');
        expect(liveTvAddonUrl('http://127.0.0.1:11470/', null)).toBe(null);
        expect(liveTvAddonUrl(null, 'http://pc:7862')).toBe('http://pc:7862/manifest.json');
    });

    it('is offered once per address and never over an installed copy', () => {
        const url = 'http://pc:7862/manifest.json';
        expect(shouldOfferLiveTv(url, [], null)).toBe(true);
        expect(shouldOfferLiveTv(url, [], url)).toBe(false);
        expect(shouldOfferLiveTv(url, [{ manifest: { id: LIVE_TV_ADDON_ID } }], null)).toBe(false);
        expect(shouldOfferLiveTv(null, [], null)).toBe(false);
    });
});
