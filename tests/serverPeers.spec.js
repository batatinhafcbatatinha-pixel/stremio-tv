import { serverPeers } from '../src/player/useVideo';

afterEach(() => {
    delete global.fetch;
});

test('reads the peers of the torrent from the streaming server', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ peers: 25, unchoked: 0 }) }));
    await expect(serverPeers({ streamingServerURL: 'http://127.0.0.1:11470', stream: { infoHash: 'abc' } })).resolves.toBe(25);
    expect(global.fetch.mock.calls[0][0]).toBe('http://127.0.0.1:11470/abc/stats.json');
});

test('counts no peers when the server cannot tell', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('down')));
    await expect(serverPeers({ streamingServerURL: 'http://127.0.0.1:11470/', stream: { infoHash: 'abc' } })).resolves.toBe(0);
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(null) }));
    await expect(serverPeers({ streamingServerURL: 'http://127.0.0.1:11470/', stream: { infoHash: 'abc' } })).resolves.toBe(0);
    await expect(serverPeers({ stream: { infoHash: 'abc' } })).resolves.toBe(0);
});
