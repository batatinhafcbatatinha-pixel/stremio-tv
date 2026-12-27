const { createDeadSourceCheck, DEAD_MS } = require('../src/player/deadSource');

describe('a source that sends nothing', () => {
    let clock;
    let isDead;
    beforeEach(() => {
        clock = 0;
        isDead = createDeadSourceCheck(() => clock);
    });

    it('is given time to start', () => {
        clock = DEAD_MS - 1;
        expect(isDead({ peers: 3, downloadSpeed: 0, downloaded: 0 })).toBe(false);
    });

    it('is dead after that, with peers or without', () => {
        clock = DEAD_MS;
        expect(isDead({ peers: 3, downloadSpeed: 0, downloaded: 0 })).toBe(true);
        expect(isDead(null)).toBe(true);
    });

    it('is dead when it only trickles', () => {
        for (clock = 0; clock < DEAD_MS; clock += 1000) isDead({ peers: 1, downloadSpeed: 10000, downloaded: 0 });
        clock = DEAD_MS;
        expect(isDead({ peers: 1, downloadSpeed: 10000, downloaded: 0 })).toBe(true);
    });

    it('is not once enough came, in pieces or on the way', () => {
        clock = DEAD_MS;
        expect(isDead({ downloadSpeed: 0, downloaded: 8 * 1024 * 1024 })).toBe(false);
        clock = 0;
        const other = createDeadSourceCheck(() => clock);
        for (clock = 0; clock <= DEAD_MS; clock += 1000) other({ downloadSpeed: 300000, downloaded: 0 });
        expect(other({ downloadSpeed: 0, downloaded: 0 })).toBe(false);
    });
});
