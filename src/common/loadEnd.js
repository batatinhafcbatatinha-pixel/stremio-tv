// The last catalog to ask the core for: `ahead` more catalogs past the
// focused one. A catalog that failed or came back empty shows no row, so it
// does not count: with a fixed distance, a few failures in a row (one addon
// down) ended the screen there and the catalogs after them were never asked.
export const loadEnd = (catalogs, from, ahead) => {
    let end = from;
    for (let left = ahead; left > 0 && end < catalogs.length - 1;) {
        end += 1;
        const content = catalogs[end].content;
        const noRow = content && (content.type === 'Err' || (content.type === 'Ready' && content.content.length === 0));
        if (!noRow) left -= 1;
    }
    return end;
};
