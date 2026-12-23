const { installDisabledFetch } = require('../src/disabledFetch');
const { setAddonDisabled, withoutDisabled } = require('../src/common/disabledAddons');

const OFF = 'https://a.example/x/manifest.json';
const ON = 'https://b.example/manifest.json';

test('the core asks nothing of an addon turned off', async () => {
    let receive;
    const network = jest.fn(async () => 'answer');
    const scope = { fetch: network, postMessage: () => null, addEventListener: (_, listener) => { receive = listener; } };
    installDisabledFetch(scope);
    const event = { data: { disabledAddons: [OFF] }, stopImmediatePropagation: jest.fn() };
    receive(event);
    expect(event.stopImmediatePropagation).toHaveBeenCalled();
    await expect(scope.fetch('https://a.example/x/stream/movie/tt1.json')).rejects.toThrow('turned off');
    await expect(scope.fetch(OFF)).resolves.toBe('answer');
    await expect(scope.fetch('https://b.example/stream/movie/tt1.json')).resolves.toBe('answer');
    receive({ data: { disabledAddons: [] }, stopImmediatePropagation: () => null });
    await expect(scope.fetch('https://a.example/x/stream/movie/tt1.json')).resolves.toBe('answer');
});

test('its sources and catalogs are not offered', () => {
    const group = (transportUrl) => ({ addon: { transportUrl }, content: { type: 'Ready', content: [{}] } });
    const details = { streams: [group(OFF), group(ON)] };
    setAddonDisabled(OFF, true);
    expect(withoutDisabled('meta_details', details).streams.map((item) => item.content.type)).toEqual(['Err', 'Ready']);
    expect(withoutDisabled('discover', { selectable: { catalogs: [group(OFF), group(ON)] } }).selectable.catalogs).toHaveLength(1);
    setAddonDisabled(OFF, false);
    expect(withoutDisabled('meta_details', details)).toBe(details);
});

test('an addon that does not answer is marked until it answers again', async () => {
    const { failingAddons, addonAnswered } = require('../src/common/failingAddons');
    const answers = {};
    const scope = {
        fetch: (url) => (answers[url] instanceof Error ? Promise.reject(answers[url]) : Promise.resolve(answers[url])),
        addEventListener: () => null,
        postMessage: ({ addonAnswer }) => addonAnswered(addonAnswer),
    };
    installDisabledFetch(scope);
    const answer = (status, type = 'application/json') => ({ status, headers: { get: () => type } });
    const ask = async (url, result) => {
        answers[url] = result;
        await scope.fetch(url).catch(() => null);
        return failingAddons();
    };
    const stream = 'https://a.example/x/stream/movie/tt1.json';
    // Nothing has answered yet: it may be the connection.
    expect(await ask(stream, new TypeError('Failed to fetch'))).toEqual([]);
    await ask('https://b.example/catalog/movie/top.json', answer(200));
    expect(await ask(stream, new TypeError('Failed to fetch'))).toEqual([OFF]);
    expect(JSON.parse(window.localStorage.getItem('addons.failing'))).toEqual([OFF]);
    expect(await ask(stream, answer(404))).toEqual([OFF]);
    expect(await ask(stream, answer(200))).toEqual([]);
    expect(await ask(stream, answer(404))).toEqual([]);
    expect(await ask(stream, answer(200, 'text/html'))).toEqual([OFF]);
    expect(await ask(stream, answer(200))).toEqual([]);
    expect(await ask(stream, answer(503))).toEqual([OFF]);
    expect(await ask('https://c.example/other.json', answer(503))).toEqual([OFF]);
});
