const { installDisabledFetch } = require('../src/disabledFetch');
const { setAddonDisabled, withoutDisabled } = require('../src/common/disabledAddons');

const OFF = 'https://a.example/x/manifest.json';
const ON = 'https://b.example/manifest.json';

test('the core asks nothing of an addon turned off', async () => {
    let receive;
    const network = jest.fn(async () => 'answer');
    const scope = { fetch: network, addEventListener: (_, listener) => { receive = listener; } };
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
