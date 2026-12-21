// Scheduling for the artwork pipeline of common/decoded.js, kept apart so it
// can be tested without a worker or a canvas.

// Requests handed to the image worker, at most `limit` at a time, higher
// priority first, then in order. All at once, the 24 posters of a library
// page were fetched and decoded together and the first row showed with the
// last one; in turns the first row (asked for first) comes first.
export const createRequestQueue = ({ limit, send }) => {
    const waiting = []; // { id, message, priority }
    const sent = new Set();
    const pump = () => {
        while (sent.size < limit && waiting.length > 0) {
            const next = waiting.shift();
            sent.add(next.id);
            send(next.message);
        }
    };
    return {
        add(id, message, priority = 0) {
            let index = waiting.length;
            while (index > 0 && waiting[index - 1].priority < priority) index--;
            waiting.splice(index, 0, { id, message, priority });
            pump();
        },
        // The worker answered, or the answer is no longer awaited: either
        // way the turn is free (an answer after a timeout is not counted twice).
        done(id) {
            const index = waiting.findIndex((entry) => entry.id === id);
            if (index !== -1) waiting.splice(index, 1);
            if (sent.delete(id)) pump();
        },
        // Not wanted any more: dropped if it was not sent yet.
        cancel(id) {
            const index = waiting.findIndex((entry) => entry.id === id);
            if (index !== -1) waiting.splice(index, 1);
        },
    };
};

// Copies into canvases, at most `perFrame` per frame. A row coming into view
// drew its ~12 posters in one frame (617 ms of drawImage in a 6.8 s profile
// of ↑↓ on the home); spread out, each frame stays short.
export const createDrawQueue = ({ perFrame, schedule }) => {
    const jobs = [];
    let scheduled = false;
    const run = () => {
        scheduled = false;
        for (let count = 0; count < perFrame && jobs.length > 0; count++) {
            const job = jobs.shift();
            try {
                job();
            } catch (error) {
                // one broken canvas does not stop the others
            }
        }
        if (jobs.length > 0) request();
    };
    const request = () => {
        if (scheduled) return;
        scheduled = true;
        schedule(run);
    };
    return {
        // Returns a cancel function for a job not run yet.
        add(job) {
            jobs.push(job);
            request();
            return () => {
                const index = jobs.indexOf(job);
                if (index !== -1) jobs.splice(index, 1);
            };
        },
    };
};

// Decoded pictures kept for when the same poster comes back (a row leaving
// the focus loses its canvases, and ↑↓ brings it back): drawn again from
// memory instead of fetched, decoded and scaled again. Least recently used
// ones are closed past `maxBytes`, never while a draw still needs them.
export const createBitmapCache = ({ maxBytes }) => {
    const entries = new Map(); // key -> { bitmap, bytes, users }
    let total = 0;
    const trim = () => {
        const keys = entries.keys();
        for (let step = keys.next(); !step.done && total > maxBytes; step = keys.next()) {
            const entry = entries.get(step.value);
            if (entry.users > 0) continue;
            entries.delete(step.value);
            total -= entry.bytes;
            entry.bitmap.close();
        }
    };
    return {
        get size() {
            return total;
        },
        // A cached bitmap, held until release(); null when not cached.
        take(key) {
            const entry = entries.get(key);
            if (!entry) return null;
            entries.delete(key);
            entries.set(key, entry);
            entry.users++;
            return entry.bitmap;
        },
        // Keeps a new bitmap (held once, by the caller); false when it is too
        // big for the cache and stays the caller's to close.
        put(key, bitmap, bytes) {
            if (bytes > maxBytes / 4 || entries.has(key)) return false;
            entries.set(key, { bitmap, bytes, users: 1 });
            total += bytes;
            trim();
            return true;
        },
        release(key) {
            const entry = entries.get(key);
            if (!entry) return;
            entry.users = Math.max(0, entry.users - 1);
            trim();
        },
    };
};
