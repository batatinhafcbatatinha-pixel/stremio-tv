// Which posters of a grid exist in the page. On the 2018 LG every poster ever
// passed stayed there, and going down Discover without stopping ended the app
// at ~800 of them (300 MB): there, only the rows around the focus exist, with
// an empty block as tall as the rows that left above them.
const ROWS_KEPT = 3;

// Children of the grid before any row left: posters per row and the height of
// one (0 while there is a single row).
export const measureGrid = (tops) => {
    if (tops.length < 2) return null;
    let columns = 1;
    while (columns < tops.length && tops[columns] === tops[0]) columns++;
    const rows = Math.floor((tops.length - 1) / columns);
    return { columns, rowHeight: rows > 0 ? (tops[rows * columns] - tops[0]) / rows : 0 };
};

// The place in the page of a poster: the rows that enter take over the
// elements of the ones that leave. Made anew at every row, the old browser
// gathered the ones thrown away too late, and an arrow held for 2 minutes
// ended the app even with the whole list loaded. No two posters kept at the
// same time share one.
export const slotOf = (index, columns) => index % ((2 * ROWS_KEPT + 1) * columns);

// First poster kept, the one after the last, and the height left above.
export const gridWindow = ({ focus, count, columns, rowHeight }) => {
    if (!(rowHeight > 0)) return { first: 0, end: count, above: 0 };
    const row = Math.floor(focus / columns);
    const firstRow = Math.max(0, row - ROWS_KEPT);
    return { first: firstRow * columns, end: Math.min(count, (row + ROWS_KEPT + 1) * columns), above: firstRow * rowHeight };
};
