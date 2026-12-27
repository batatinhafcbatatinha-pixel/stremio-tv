// Remote-control navigation (D-pad), built for TVs.
//
// The page is split into areas (`data-nav="<id>"`: a row, a bar, a menu);
// inside an area, the focusable things are `[data-nav-item]`. An arrow first
// looks for the next item inside the current area and only then for the
// nearest area; entering an area lands on the item it remembers.
//
// The browser's own focus is not used: the current item gets
// `data-focused="true"` and CSS draws it. Nothing makes the browser scroll
// or restyle on focus; scrolling is a CSS transform on the `data-nav-scroll`
// container (`x` or `y`), animated by the compositor.
//
// Attributes:
//   data-nav="id"            an area
//   data-nav-item            a focusable element (its closest area owns it)
//   data-nav-key="k"         stable key to remember an item across re-renders
//   data-nav-default         the item an area enters on the first time
//   data-nav-throttle="ms"   minimum time between moves inside the area
//   data-nav-autofocus       the area takes focus as soon as it appears
//   data-nav-scope           while visible, only areas inside it are reachable
//   data-nav-scroll="x|y"    container moved by transform to show the focus
//   data-nav-anchor          (inside a y scroll) the block brought to the top
//   data-nav-scroll-clamp    never scroll past the end of the list (y), or of the row (x)
//   data-nav-scroll-top      (on a y scroll) stay at the top while the focus fits there
//   data-nav-scroll-margin   (on a y scroll, rem) room kept above the focus
//   data-nav-stay="down"     (around areas) this arrow never leaves it for an area outside
//
// A text field (<input data-nav-item>) is passed over like any item; OK
// starts typing in it (the TV shows its keyboard), Back or up/down stop.
//   data-nav-disabled        an item that cannot be focused

import { pickNext, pickAligned } from './geometry';
import { SMALL_TV } from '../common/smallTv';

// A 3D transform gives the container a layer of its own, which the small TV
// has no video memory for.
const translate = SMALL_TV ? (x, y) => `translate(${x}, ${y})` : (x, y) => `translate3d(${x}, ${y}, 0)`;

const KEYS = {
    up: [38, 29460],
    down: [40, 29461],
    left: [37, 4],
    right: [39, 5],
    enter: [13, 29443, 65376],
    back: [8, 27, 461, 10009],
    play: [415],
    pause: [19],
    playPause: [10252, 179],
    stop: [413],
    rewind: [412],
    forward: [417],
    // CH+/CH-: Samsung ChannelUp/Down, LG sends PageUp/PageDown.
    channelUp: [427, 33],
    channelDown: [428, 34],
    // Colour keys (same codes on Samsung and LG) and Info.
    // Next / previous track (voice, some remotes).
    nextTrack: [10233, 176],
    previousTrack: [10232, 177],
    red: [403],
    green: [404],
    yellow: [405],
    blue: [406],
    info: [457],
    digit0: [48, 96], digit1: [49, 97], digit2: [50, 98], digit3: [51, 99], digit4: [52, 100],
    digit5: [53, 101], digit6: [54, 102], digit7: [55, 103], digit8: [56, 104], digit9: [57, 105],
};

const ACTION_BY_CODE = Object.keys(KEYS).reduce((map, action) => {
    KEYS[action].forEach((code) => {
        map[code] = action;
    });
    return map;
}, {});

const MOVES = { up: true, down: true, left: true, right: true };
const DEFAULT_THROTTLE = 90;

const isVisible = (element) => element.isConnected && element.getClientRects().length > 0;

const rectOf = (element) => element.getBoundingClientRect();

// The part of a list taller than the screen that shows: measured whole, "left"
// from its first item went to whatever was beside its middle, far below.
const shownRect = (element) => {
    const { left, right, top, bottom } = rectOf(element);
    const start = Math.max(0, Math.min(top, window.innerHeight));
    const end = Math.max(start, Math.min(bottom, window.innerHeight));
    return { left, right, top: start, bottom: end, width: right - left, height: end - start };
};

const areaOf = (item) => item.closest('[data-nav]');

// An item belongs to its closest area. Most areas (a row, a grid) hold no
// other area, so every item inside is theirs and the per-item `closest` walk
// up the tree, which a key press paid for every poster, is skipped.
const ownsItem = (area, item, nested) => (!nested || areaOf(item) === area) && !item.hasAttribute('data-nav-disabled');

const itemsOf = (area) => {
    const items = [];
    const all = area.querySelectorAll('[data-nav-item]');
    const nested = area.querySelector('[data-nav]') !== null;
    for (let index = 0; index < all.length; index++) {
        if (ownsItem(area, all[index], nested)) items.push(all[index]);
    }
    return items;
};

// Same as itemsOf(area).length > 0, stopping at the first item.
const hasItems = (area) => {
    const all = area.querySelectorAll('[data-nav-item]');
    const nested = area.querySelector('[data-nav]') !== null;
    for (let index = 0; index < all.length; index++) {
        if (ownsItem(area, all[index], nested)) return true;
    }
    return false;
};

const keyOf = (item, area) => item.getAttribute('data-nav-key') ?? String(itemsOf(area).indexOf(item));

const findByKey = (area, key) => {
    if (key === null || key === undefined) return null;
    const items = itemsOf(area);
    return items.find((item) => item.getAttribute('data-nav-key') === key) ?? items[Number(key)] ?? null;
};

// Offset of `element` inside `container` along `prop` (offsetLeft/offsetTop),
// through intermediate positioned parents.
const offsetWithin = (element, container, prop) => {
    let offset = 0;
    let node = element;
    while (node && node !== container) {
        offset += node[prop];
        node = node.offsetParent;
        if (node && !container.contains(node)) return offset - container[prop];
    }
    return offset;
};

const rootFontSize = () => parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;

const createNavigation = () => {
    let current = null;
    const memory = new Map(); // area id -> item key
    const history = []; // [area id, item key], most recent last
    const lastMove = new Map(); // area id -> time of the last move inside it
    const interceptors = []; // functions (action, event) => true when handled
    const listeners = new Set(); // functions (item) on every focus change
    const seenAutofocus = new WeakSet();
    let moves = 0; // arrow presses so far (see moves())
    let observer = null;
    let scheduled = false;

    const scope = () => {
        const scopes = document.querySelectorAll('[data-nav-scope]');
        for (let index = scopes.length - 1; index >= 0; index--) {
            if (isVisible(scopes[index])) return scopes[index];
        }
        return document.body;
    };

    const areas = () => {
        const root = scope();
        return Array.prototype.filter.call(root.querySelectorAll('[data-nav]'), (area) => isVisible(area) && hasItems(area));
    };

    const scrollTo = (item) => {
        let node = item.parentElement;
        while (node && node !== document.body) {
            const axis = node.getAttribute('data-nav-scroll');
            if (axis === 'x' || axis === 'y') {
                const target = axis === 'y' ? (item.closest('[data-nav-anchor]') ?? item) : item;
                const first = node.firstElementChild;
                const start = first ? offsetWithin(first, node, axis === 'x' ? 'offsetLeft' : 'offsetTop') : 0;
                const margin = axis === 'y' ? (Number(node.getAttribute('data-nav-scroll-margin')) || 0) * rootFontSize() : 0;
                let offset = Math.max(0, offsetWithin(target, node, axis === 'x' ? 'offsetLeft' : 'offsetTop') - start - margin);
                // Pages whose top already shows the focus stay at the top (filters above a grid).
                if (axis === 'y' && node.hasAttribute('data-nav-scroll-top') && node.parentElement) {
                    const bottom = offsetWithin(target, node, 'offsetTop') - start + target.offsetHeight;
                    if (bottom <= node.parentElement.clientHeight) offset = 0;
                }
                // Lists that fit, or their end, stay put instead of leaving space below.
                if (axis === 'y' && node.hasAttribute('data-nav-scroll-clamp') && node.parentElement) {
                    offset = Math.min(offset, Math.max(0, node.offsetHeight - node.parentElement.clientHeight));
                }
                // A block taller than the screen: its lower items, with the one after them, come into view.
                if (axis === 'y' && target !== item) {
                    const bottom = offsetWithin(item, node, 'offsetTop') + item.offsetHeight;
                    // A page's own wrapper has no height.
                    const screen = (node.parentElement && node.parentElement.clientHeight) || window.innerHeight;
                    if (bottom - offset > screen) offset = bottom + item.offsetHeight - screen;
                }
                // A row scrolled to its last items keeps the screen full instead of an empty tail.
                if (axis === 'x' && node.hasAttribute('data-nav-scroll-clamp') && node.parentElement) {
                    // clientWidth counts the padding, and the row starts after it:
                    // without this the last poster stayed cut at the edge.
                    const { paddingLeft, paddingRight } = window.getComputedStyle(node.parentElement);
                    const room = node.parentElement.clientWidth - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0);
                    offset = Math.min(offset, Math.max(0, node.scrollWidth - room));
                }
                const transform = translate(axis === 'x' ? `${-offset}px` : '0', axis === 'x' ? '0' : `${-offset}px`);
                if (node.style.transform !== transform) node.style.transform = transform;
            }
            node = node.parentElement;
        }
    };

    const focus = (item, { scroll = true } = {}) => {
        if (!item || item === current) return;
        const area = areaOf(item);
        if (current && current.isConnected) {
            current.removeAttribute('data-focused');
            const previousArea = areaOf(current);
            if (previousArea && previousArea !== area) previousArea.removeAttribute('data-focused-area');
            current.dispatchEvent(new CustomEvent('navblur', { bubbles: true }));
            if (current.tagName === 'INPUT' && document.activeElement === current) current.blur();
        }
        current = item;
        item.setAttribute('data-focused', 'true');
        if (area) {
            area.setAttribute('data-focused-area', 'true');
            const id = area.getAttribute('data-nav');
            const key = keyOf(item, area);
            memory.set(id, key);
            history.push([id, key]);
            if (history.length > 50) history.shift();
        }
        if (scroll) scrollTo(item);
        item.dispatchEvent(new CustomEvent('navfocus', { bubbles: true }));
        listeners.forEach((listener) => listener(item));
    };

    // The item an area is entered on: the one it remembers, its default, or
    // the visible one in line with where focus comes from.
    const entryOf = (area, from, direction) => {
        const remembered = findByKey(area, memory.get(area.getAttribute('data-nav')));
        if (remembered) return remembered;
        const items = itemsOf(area);
        const preferred = items.find((item) => item.hasAttribute('data-nav-default'));
        if (preferred) return preferred;
        if (from && direction) {
            const width = window.innerWidth;
            const height = window.innerHeight;
            const onScreen = items.filter((item) => {
                const rect = rectOf(item);
                return rect.right > 0 && rect.left < width && rect.bottom > 0 && rect.top < height;
            });
            const pool = onScreen.length > 0 ? onScreen : items;
            const index = pickAligned(from, pool.map(rectOf), direction);
            if (index !== -1) return pool[index];
        }
        return items[0] ?? null;
    };

    const focusArea = (area, from, direction) => focus(entryOf(area, from, direction));

    const move = (direction) => {
        moves += 1;
        if (!current || !isVisible(current)) {
            restore();
            return;
        }
        const area = areaOf(current);
        const id = area ? area.getAttribute('data-nav') : '';
        const throttle = Number(area?.getAttribute('data-nav-throttle')) || DEFAULT_THROTTLE;
        const now = Date.now();
        if (now - (lastMove.get(id) ?? 0) < throttle) return;
        lastMove.set(id, now);

        const from = rectOf(current);
        if (area) {
            const siblings = itemsOf(area).filter((item) => item !== current);
            const index = pickNext(from, siblings.map(rectOf), direction);
            if (index !== -1) {
                focus(siblings[index]);
                return;
            }
        }
        const stay = area ? area.closest(`[data-nav-stay="${direction}"]`) : null;
        const others = areas().filter((candidate) => candidate !== area && !candidate.contains(area) && !(area && area.contains(candidate)) && (!stay || stay.contains(candidate)));
        const sideways = direction === 'left' || direction === 'right';
        const index = pickNext(area ? (sideways ? shownRect(area) : rectOf(area)) : from, others.map(rectOf), direction);
        if (index !== -1) focusArea(others[index], from, direction);
    };

    const press = (item) => {
        item.setAttribute('data-pressed', 'true');
        setTimeout(() => item.removeAttribute('data-pressed'), 120);
        if (item.tagName === 'INPUT') item.focus();
        else item.click();
    };

    const restore = () => {
        const candidates = areas();
        if (candidates.length === 0) return;
        for (let index = history.length - 1; index >= 0; index--) {
            const [id, key] = history[index];
            const area = candidates.find((candidate) => candidate.getAttribute('data-nav') === id);
            if (area) {
                focus(findByKey(area, key) ?? entryOf(area));
                return;
            }
        }
        const autofocus = candidates.filter((area) => area.hasAttribute('data-nav-autofocus'));
        focusArea(autofocus[autofocus.length - 1] ?? candidates[0]);
    };

    // After DOM changes: give focus to an area that just appeared with
    // data-nav-autofocus, or bring it back if the focused item went away.
    const check = () => {
        scheduled = false;
        const fresh = Array.prototype.filter.call(scope().querySelectorAll('[data-nav-autofocus]'), (area) => !seenAutofocus.has(area) && isVisible(area) && hasItems(area));
        fresh.forEach((area) => seenAutofocus.add(area));
        if (fresh.length > 0 && !(current && fresh[fresh.length - 1].contains(current))) {
            focusArea(fresh[fresh.length - 1]);
            return;
        }
        if (!current || !isVisible(current) || !scope().contains(current)) restore();
    };

    const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(check);
    };

    const onKeyDown = (event) => {
        const action = ACTION_BY_CODE[event.keyCode];
        if (!action) return;
        const typing = current && current.tagName === 'INPUT' && document.activeElement === current;
        // Inside a text field, Backspace deletes and left/right move the caret.
        if (typing && (event.keyCode === 8 || action.indexOf('digit') === 0 || ((action === 'left' || action === 'right') && current.value.length > 0))) return;
        if (typing && action === 'back') {
            event.preventDefault();
            current.blur();
            return;
        }
        for (let index = interceptors.length - 1; index >= 0; index--) {
            if (interceptors[index](action, event) === true) {
                event.preventDefault();
                return;
            }
        }
        if (MOVES[action]) {
            event.preventDefault();
            move(action);
        } else if (action === 'enter') {
            if (typing) return;
            event.preventDefault();
            if (current && !event.repeat) press(current);
        } else if (action === 'back') {
            event.preventDefault();
            if (!event.repeat) emitBack();
        }
    };

    let backHandler = () => window.history.back();
    const emitBack = () => backHandler();

    // The Magic Remote (LG) and a mouse point: hovering focuses without scrolling.
    const onMouseOver = (event) => {
        const item = event.target instanceof Element ? event.target.closest('[data-nav-item]') : null;
        if (item && !item.hasAttribute('data-nav-disabled') && scope().contains(item)) focus(item, { scroll: false });
    };

    return {
        start() {
            document.addEventListener('keydown', onKeyDown);
            document.addEventListener('mouseover', onMouseOver);
            observer = new MutationObserver(schedule);
            observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-nav-scope', 'hidden', 'data-nav-disabled'] });
            schedule();
        },
        stop() {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('mouseover', onMouseOver);
            if (observer) observer.disconnect();
        },
        // Handlers run before navigation, newest first; return true to consume.
        intercept(handler) {
            interceptors.push(handler);
            return () => {
                const index = interceptors.indexOf(handler);
                if (index !== -1) interceptors.splice(index, 1);
            };
        },
        onBack(handler) {
            backHandler = handler;
        },
        // A count of arrow presses: a screen compares two readings to know
        // whether the user moved in between (and owns the focus now).
        moves() {
            return moves;
        },
        onFocus(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        focus,
        // Something above the focus came or went: back in line with it.
        settle() {
            if (current && current.isConnected) scrollTo(current);
        },
        focusArea(id) {
            const area = document.querySelector(`[data-nav="${id}"]`);
            if (area) focusArea(area);
        },
        // Where focus is, [area id, item key], to land there again once the
        // screen is mounted anew (the language changed).
        place() {
            if (!current || !current.isConnected) return null;
            const area = areaOf(current);
            return area ? [area.getAttribute('data-nav'), keyOf(current, area)] : null;
        },
        focusPlace(place) {
            if (!place) return false;
            const area = areas().find((candidate) => candidate.getAttribute('data-nav') === place[0]);
            const item = area ? findByKey(area, place[1]) : null;
            if (!item) return false;
            // The areas that just appeared do not take focus away from it.
            Array.prototype.forEach.call(scope().querySelectorAll('[data-nav-autofocus]'), (candidate) => seenAutofocus.add(candidate));
            focus(item);
            return true;
        },
        forget(id) {
            memory.delete(id);
        },
        // Reset the scroll of a container (a new page of content).
        resetScroll(container) {
            if (container) container.style.transform = translate('0', '0');
        },
        get current() {
            return current;
        },
        move,
        check,
    };
};

const navigation = createNavigation();

export default navigation;
export { createNavigation, KEYS };
