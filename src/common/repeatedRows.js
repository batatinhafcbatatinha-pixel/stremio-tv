// One addon installed twice (two addresses) answers the same catalogs twice:
// the same row came up again further down (Serializd on the Samsung). Says
// whether a catalog repeats, item by item, one already seen by this checker.
export const createRepeatCheck = () => {
    const seen = new Set();
    return (catalog, items) => {
        const addon = catalog.addon?.manifest?.id;
        if (!addon) return false;
        const key = JSON.stringify([addon, catalog.type, catalog.id, items.map((item) => item.id)]);
        if (seen.has(key)) return true;
        seen.add(key);
        return false;
    };
};
