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
    it('keeps the focused item on screen in a section taller than it', () => {
        const rows = Array.from({ length: 20 }, (_, index) => item(`r${index}`, `0 ${index * 60} 1000 60`)).join('');
        document.body.innerHTML = `
            <div id="screen"><div id="scroll" data-nav-scroll="y">
                <section id="section" data-nav-anchor><div data-nav="rows" data-nav-autofocus>${rows}</div></section>
            </div></div>`;
        const place = (element, top, height) => {
            Object.defineProperty(element, 'offsetTop', { value: top });
            Object.defineProperty(element, 'offsetHeight', { value: height });
            Object.defineProperty(element, 'offsetParent', { value: document.getElementById('scroll') });
        };
        Object.defineProperty(document.getElementById('screen'), 'clientHeight', { value: 600 });
        place(document.getElementById('section'), 0, 1200);
        document.querySelectorAll('[data-nav-item]').forEach((element, index) => place(element, index * 60, 60));
        const scroll = document.getElementById('scroll');
        const navigation = createNavigation();
        navigation.check();
        navigation.focus(document.querySelector('[data-nav-key="r9"]'));
        expect(scroll.style.transform).toBe('translate3d(0, 0px, 0)');
        // Its last row, as when coming up from the section below.
        navigation.focus(document.querySelector('[data-nav-key="r19"]'));
        expect(scroll.style.transform).toBe('translate3d(0, -660px, 0)');
    });

    it('brings the last item of a row whole on screen, inside the margins', () => {
        const items = Array.from({ length: 20 }, (_, index) => item(`p${index}`, `${index * 200} 0 180 260`)).join('');
        document.body.innerHTML = `
            <div id="viewport" style="padding: 10px 50px"><div id="track" data-nav="row" data-nav-scroll="x" data-nav-scroll-clamp data-nav-autofocus>${items}</div></div>`;
        const track = document.getElementById('track');
        Object.defineProperty(document.getElementById('viewport'), 'clientWidth', { value: 1100 });
        Object.defineProperty(track, 'scrollWidth', { value: 3980 });
        document.querySelectorAll('[data-nav-item]').forEach((element, index) => {
            Object.defineProperty(element, 'offsetLeft', { value: index * 200 });
            Object.defineProperty(element, 'offsetParent', { value: track });
        });
        const navigation = createNavigation();
        navigation.check();
        navigation.focus(document.querySelector('[data-nav-key="p5"]'));
        expect(track.style.transform).toBe('translate3d(-1000px, 0, 0)');
        // 3980 of posters in the 1000 between the margins.
        navigation.focus(document.querySelector('[data-nav-key="p19"]'));
        expect(track.style.transform).toBe('translate3d(-2980px, 0, 0)');
    });

    it('goes left from the top of a long list to the menu beside it, not to what is beside its middle', () => {
        const rows = Array.from({ length: 30 }, (_, index) => item(`r${index}`, `160 ${160 + index * 85} 1000 80`)).join('');
        document.body.innerHTML = `
            <div data-nav="sidebar" data-box="0 160 100 500">${item('menu', '0 530 100 60')}</div>
            <div data-nav="account" data-box="0 700 100 60">${item('account', '0 700 100 60')}</div>
            <div data-nav="list" data-nav-autofocus data-box="160 160 1000 2550">${rows}</div>`;
        const navigation = createNavigation();
        navigation.check();
        expect(navigation.current.getAttribute('data-nav-key')).toBe('r0');
        navigation.move('left');
        expect(navigation.current.getAttribute('data-nav-key')).toBe('menu');
    });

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

    it('goes back in line with the focus when a block above it leaves', () => {
        document.body.innerHTML = `<div id="screen"><div id="scroll" data-nav-scroll="y">
            <section id="notice"></section><section id="row" data-nav-anchor data-nav="row" data-nav-autofocus>${item('a', '0 100 100 100')}</section></div></div>`;
        const scroll = document.getElementById('scroll'), notice = document.getElementById('notice'), row = document.getElementById('row');
        let top = 112;
        Object.defineProperty(row, 'offsetTop', { get: () => top });
        [notice, row].forEach((element) => Object.defineProperty(element, 'offsetParent', { value: scroll }));
        const navigation = createNavigation();
        navigation.focus(row.firstElementChild);
        expect(scroll.style.transform).toContain('-112px');
        notice.remove();
        top = 0;
        navigation.settle();
        expect(scroll.style.transform).not.toContain('-112px');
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
