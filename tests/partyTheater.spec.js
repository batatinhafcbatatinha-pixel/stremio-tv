const { EMOTES, avatarLook, initials, seatPeople, wheelStep } = require('../src/player/party/theaterModel');

describe('party theater', () => {
    const people = (count) => Array.from({ length: count }, (_, index) => ({ id: index + 1, name: `P${index + 1}` }));

    it('puts you in the middle seat and the others around', () => {
        const { row, hidden } = seatPeople(people(3), 2);
        expect(row.map((person) => person?.id ?? null)).toEqual([null, null, 3, 2, 1, null, null, null]);
        expect(hidden).toBe(0);
    });

    it('shows at most eight and counts the rest', () => {
        const { row, hidden } = seatPeople(people(11), 11);
        expect(row.filter(Boolean)).toHaveLength(8);
        expect(row.some((person) => person?.id === 11)).toBe(true);
        expect(hidden).toBe(3);
    });

    it('works before the server says who you are', () => {
        expect(seatPeople(people(2), null).row.filter(Boolean)).toHaveLength(2);
    });

    it('draws the same avatar for the same name', () => {
        expect(avatarLook('Ana Souza')).toEqual(avatarLook('Ana Souza'));
        expect(initials('Ana Souza')).toBe('AS');
        expect(initials('duds')).toBe('DU');
        expect(initials('')).toBe('?');
    });

    it('goes around the reaction wheel', () => {
        expect(EMOTES).toHaveLength(8);
        expect(wheelStep(0, -1)).toBe(7);
        expect(wheelStep(7, 1)).toBe(0);
    });
});


describe('party avatar look code', () => {
    const { PARTS, choices, encodeLook, decodeLook, defaultIndexes, avatarLook: lookOf, randomIndexes, savedAvatar, saveAvatar } = require('../src/player/party/avatarModel');

    it('gives different people different looks', () => {
        const names = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabi', 'Hugo'];
        const looks = new Set(names.map((name) => encodeLook(defaultIndexes(name))));
        expect(looks.size).toBe(names.length);
        for (const key of ['face', 'build', 'neck', 'top']) {
            expect(new Set(names.map((name) => lookOf(name)[key])).size).toBeGreaterThan(1);
        }
    });

    it('round-trips a chosen look', () => {
        const indexes = randomIndexes(() => 0.999);
        expect(indexes).toEqual(PARTS.map((part) => choices(part).length - 1));
        const code = encodeLook(indexes);
        expect(code).toMatch(/^[0-9a-z]+$/);
        expect(decodeLook(code, 'Ana')).toEqual(indexes);
        expect(lookOf('Ana', code)).toEqual(lookOf('Bruno', code));
    });

    it('falls back to the name for missing or bad digits', () => {
        const fallback = defaultIndexes('Ana');
        expect(decodeLook(null, 'Ana')).toEqual(fallback);
        const code = `z${encodeLook(fallback).slice(1, 3)}`;
        expect(decodeLook(code, 'Ana')).toEqual(fallback);
    });

    it('keeps the look on the device', () => {
        const store = new Map();
        global.window = { localStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) } };
        expect(savedAvatar()).toBeNull();
        saveAvatar('0a1');
        expect(savedAvatar()).toBe('0a1');
        window.localStorage.setItem('party.avatar', '<bad>');
        expect(savedAvatar()).toBeNull();
        delete global.window;
        expect(savedAvatar()).toBeNull();
    });
});

