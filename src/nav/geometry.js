// Geometry for remote-control navigation: which candidate is "next" in a
// direction. Pure functions over rectangles ({ left, top, right, bottom }),
// so they are tested without a DOM.

export const DIRECTIONS = ['up', 'down', 'left', 'right'];

const horizontal = (direction) => direction === 'left' || direction === 'right';

// Distance between two ranges on one axis (0 when they overlap).
const rangeGap = (startA, endA, startB, endB) => Math.max(0, startB - endA, startA - endB);

// How far `to` lies past `from` in `direction`, or null when it is not in
// that direction at all. A small tolerance lets slightly overlapping items
// (a scaled focused card) still count as neighbours.
export const gapInDirection = (from, to, direction, tolerance = 4) => {
    switch (direction) {
        case 'right': return to.left >= from.right - tolerance ? Math.max(0, to.left - from.right) : null;
        case 'left': return to.right <= from.left + tolerance ? Math.max(0, from.left - to.right) : null;
        case 'down': return to.top >= from.bottom - tolerance ? Math.max(0, to.top - from.bottom) : null;
        case 'up': return to.bottom <= from.top + tolerance ? Math.max(0, from.top - to.bottom) : null;
        default: return null;
    }
};

// Lower is better: distance along the direction, plus a heavier penalty for
// being off to the side, plus a light pull towards aligned centres.
export const score = (from, to, direction) => {
    const gap = gapInDirection(from, to, direction);
    if (gap === null) return null;
    const side = horizontal(direction) ?
        rangeGap(from.top, from.bottom, to.top, to.bottom)
        :
        rangeGap(from.left, from.right, to.left, to.right);
    const centre = horizontal(direction) ?
        Math.abs((from.top + from.bottom) / 2 - (to.top + to.bottom) / 2)
        :
        Math.abs((from.left + from.right) / 2 - (to.left + to.right) / 2);
    return gap + side * 3 + centre * 0.25;
};

// Index of the best candidate rect in `direction`, or -1.
export const pickNext = (from, rects, direction) => {
    let best = -1;
    let bestScore = Infinity;
    rects.forEach((rect, index) => {
        const value = score(from, rect, direction);
        if (value !== null && value < bestScore) {
            bestScore = value;
            best = index;
        }
    });
    return best;
};

// Index of the rect closest to `from` across the axis of `direction`
// (entering a row from above lands on the item under the current one).
export const pickAligned = (from, rects, direction) => {
    let best = -1;
    let bestDistance = Infinity;
    rects.forEach((rect, index) => {
        const distance = horizontal(direction) ?
            Math.abs((from.top + from.bottom) / 2 - (rect.top + rect.bottom) / 2)
            :
            Math.abs((from.left + from.right) / 2 - (rect.left + rect.right) / 2);
        if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
        }
    });
    return best;
};
