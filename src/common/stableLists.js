// The same for one list that grows a page at a time (Discover, Library): the
// titles that did not change keep their mapped item, so only new posters
// render.
export const createStableItems = (map, same) => {
    let kept = [];
    return (list) => {
        kept = list.map((item, index) => (kept[index] !== undefined && same(kept[index], item) ? kept[index] : map(item)));
        return kept;
    };
};

// The core sends every board state as new arrays (copied from its worker),
// so a row's items were mapped again and every loaded row and poster
// re-rendered each time a catalog answered: with all 26 rows working (no
// more duplicate ids) that was 14 long tasks on the first pass down the
// home (round 4). A row whose items look the same keeps the mapped array.
// same(mappedItem, rawItem): whether the mapped item still stands for it.
export const createStableLists = (map, same) => {
    let kept = new Map(); // row id -> mapped array
    return (rows) => {
        const next = new Map();
        const result = rows.map(([id, list]) => {
            const previous = kept.get(id);
            const mapped = previous && previous.length === list.length && list.every((item, index) => same(previous[index], item)) ?
                previous
                :
                list.map(map);
            next.set(id, mapped);
            return mapped;
        });
        kept = next;
        return result;
    };
};
