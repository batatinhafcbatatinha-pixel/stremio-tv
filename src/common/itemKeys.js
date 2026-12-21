// React keys for a list of titles: the id alone, so a title that moves
// (the one just watched goes first in "Continue watching") keeps its poster
// and canvas instead of every poster up to its old place being rebuilt. An
// id listed twice gets a counter.
export const itemKeys = (items) => {
    const seen = new Map();
    return items.map((item) => {
        const id = String(item.id);
        const count = seen.get(id) || 0;
        seen.set(id, count + 1);
        return count === 0 ? id : `${id}~${count}`;
    });
};
