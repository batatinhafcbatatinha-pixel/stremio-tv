import { createNavigation } from '../src/nav/navigation';

// jsdom has no layout: every element gets the box written in its data-box
// attribute ("left top width height"), and those without one have none.
const boxOf = (element) => {
    const box = element.getAttribute && element.getAttribute('data-box');
    if (!box) return null;
    const [left, top, width, height] = box.split(' ').map(Number);
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
};

beforeAll(() => {
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
        return boxOf(this) ?? { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
    });
    jest.spyOn(Element.prototype, 'getClientRects').mockImplementation(function () {
        return boxOf(this) ? [boxOf(this)] : [];
    });
});

afterAll(() => jest.restoreAllMocks());

let now = 0;
beforeEach(() => {
    jest.spyOn(Date, 'now').mockImplementation(() => (now += 1000));
});

const item = (key, box, extra = '') => `<div data-nav-item data-nav-key="${key}" data-box="${box}" ${extra}></div>`;

describe('navigation', () => {
    it('moves inside an area, skipping disabled items and items of an area nested in it', () => {
        document.body.innerHTML = `
            <div data-nav="outer" data-box="0 0 1000 300">
                ${item('a', '0 0 100 100')}
                ${item('b', '120 0 100 100', 'data-nav-disabled')}
                <div data-nav="inner" data-box="240 0 100 100">${item('inner', '240 0 100 100')}</div>
                ${item('c', '360 0 100 100')}
            </div>
            <div data-nav="row" data-box="0 400 1000 100">
                ${item('r0', '0 400 100 100')}
                ${item('r1', '120 400 100 100')}
                ${item('r2', '240 400 100 100', 'data-nav-disabled')}
            </div>`;
        const navigation = createNavigation();
        navigation.check();
        expect(navigation.current.getAttribute('data-nav-key')).toBe('a');

        // "b" is disabled and "inner" belongs to the nested area: "c" is next in "outer".
        navigation.move('right');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('c');

        navigation.move('down');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('r1');
        navigation.move('right');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('r1');
        expect(navigation.place()).toEqual(['row', 'r1']);
    });

    it('stays on the last row of a list that keeps the down arrow', () => {
        document.body.innerHTML = `
            <div data-nav="account" data-box="0 900 80 80">${item('profile', '0 900 80 80')}</div>
            <div data-nav-stay="down">
                <div data-nav="one" data-box="100 0 1000 100">${item('a', '100 0 100 100')}</div>
                <div data-nav="two" data-box="100 200 1000 100">${item('b', '100 200 100 100')}</div>
            </div>`;
        const navigation = createNavigation();
        navigation.focusArea('one');
        navigation.move('down');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('b');
        navigation.move('down');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('b');
        navigation.move('left');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('profile');
    });

    it('counts arrow presses, so a screen can tell whether the user moved', () => {
        document.body.innerHTML = `<div data-nav="row" data-box="0 0 1000 100">${item('a', '0 0 100 100')}${item('b', '120 0 100 100')}</div>`;
        const navigation = createNavigation();
        navigation.check();
        const before = navigation.moves();
        navigation.move('right');
        navigation.move('right');
        expect(navigation.moves() - before).toBe(2);
    });

    it('never enters an area whose items are all disabled', () => {
        document.body.innerHTML = `
            <div data-nav="top" data-box="0 0 1000 100">${item('t', '0 0 100 100')}</div>
            <div data-nav="empty" data-box="0 200 1000 100">${item('e', '0 200 100 100', 'data-nav-disabled')}</div>
            <div data-nav="bottom" data-box="0 400 1000 100">${item('b', '0 400 100 100')}</div>`;
        const navigation = createNavigation();
        navigation.check();
        navigation.move('down');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('b');
    });

    it('takes focus to a new autofocus area', () => {
        document.body.innerHTML = `
            <div data-nav="first" data-box="0 0 1000 100">${item('f', '0 0 100 100')}</div>
            <div data-nav="menu" data-nav-autofocus data-box="0 200 1000 100">
                <div data-nav="sub" data-box="0 200 100 100">${item('s', '0 200 100 100')}</div>
                ${item('m', '200 200 100 100')}
            </div>`;
        const navigation = createNavigation();
        navigation.check();
        expect(navigation.current.getAttribute('data-nav-key')).toBe('m');
    });
});
