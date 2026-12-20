const recovery = require('../src/player/torrentRecovery');

test('retries Tizen torrent load failures twice at the last playback position', () => {
    const session = recovery({ platform: 'Tizen', stream: { infoHash: 'abc' }, time: 253000 });
    session.position(321983);
    session.position(null);
    expect(session.retry({ code: 3 }).time).toBe(321983);
    expect(session.retry({ code: 3 }).time).toBe(321983);
    expect(session.retry({ code: 3 })).toBeNull();
});

test('does not reload other sources or unsupported formats', () => {
    expect(recovery({ platform: 'Tizen', stream: { url: 'https://example.org' } }).retry({ code: 3 })).toBeNull();
    expect(recovery({ platform: 'Tizen', stream: { infoHash: 'abc' } }).retry({ code: 2 })).toBeNull();
});
