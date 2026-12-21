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

test('keeps retrying while the server still has peers', () => {
    const session = recovery({ platform: 'Tizen', stream: { infoHash: 'abc' }, time: 1000 });
    for (let index = 0; index < 8; index++) expect(session.retry({ code: 3 }, 25)).not.toBeNull();
    expect(session.retry({ code: 3 }, 25)).toBeNull();
    const lonely = recovery({ platform: 'Tizen', stream: { infoHash: 'abc' }, time: 1000 });
    lonely.retry({ code: 3 }, 0);
    lonely.retry({ code: 3 }, 0);
    expect(lonely.retry({ code: 3 }, 0)).toBeNull();
});

test('a failed seek reloads at the new spot, not where AVPlay still reports', () => {
    let time = 0;
    const session = recovery({ platform: 'Tizen', stream: { infoHash: 'abc' }, time: 4022000 }, () => time);
    session.position(4022500);
    session.seek(5600000);
    // AVPlay keeps reporting the old spot while it tries to get there.
    time = 60000;
    session.position(4023000);
    expect(session.retry({ code: 3 }).time).toBe(5600000);
    // Arrived: reports count again.
    session.position(5601000);
    session.position(5640000);
    expect(session.retry({ code: 3 }).time).toBe(5640000);
});

test('a seek target is let go after a few minutes of other reports', () => {
    let time = 0;
    const session = recovery({ platform: 'Tizen', stream: { infoHash: 'abc' }, time: 1000 }, () => time);
    session.seek(900000);
    time = 4 * 60 * 1000;
    session.position(300000);
    expect(session.retry({ code: 3 }).time).toBe(300000);
});

test('with peers, a streak of failures stops after 10 min; playing again starts over', () => {
    let time = 1;
    const session = recovery({ platform: 'Tizen', stream: { infoHash: 'abc' }, time: 1000 }, () => time);
    expect(session.retry({ code: 3 }, 20)).not.toBeNull();
    expect(session.retry({ code: 3 }, 20)).not.toBeNull();
    time = 11 * 60 * 1000;
    expect(session.retry({ code: 3 }, 20)).toBeNull();
    session.position(2000);
    expect(session.retry({ code: 3 }, 20)).not.toBeNull();
});
