// Personal statistics from the library the core keeps on this TV
// (`library` + `library_recent`; titles watched without being added are kept
// too, flagged temp). Watch time is the core's overallTimeWatched. The same
// numbers as the web fork's Settings > Statistics.

const BUCKETS = ['library', 'library_recent'];
const HOUR_MS = 60 * 60 * 1000;

const time = (value) => {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
};

export const readItems = (storage = typeof window !== 'undefined' ? window.localStorage : null) => {
    const byId = {};
    BUCKETS.forEach((key) => {
        try {
            const bucket = JSON.parse((storage && storage.getItem(key)) || 'null');
            const items = bucket && bucket.items ? bucket.items : {};
            Object.keys(items).forEach((id) => {
                const item = items[id];
                if (!item || typeof item._id !== 'string') return;
                const known = byId[item._id];
                if (!known || time(item._mtime) > time(known._mtime)) byId[item._id] = item;
            });
        } catch (error) {
            // unreadable bucket
        }
    });
    return Object.keys(byId).map((id) => byId[id]);
};

const watchedMs = (item) => {
    const value = item && item.state ? item.state.overallTimeWatched : 0;
    return isFinite(value) && value > 0 ? value : 0;
};

const monthKey = (date) => `${date.getFullYear()}-${date.getMonth()}`;

export const computeStats = (items, now = new Date()) => {
    const watched = items.filter((item) => watchedMs(item) > 0 || (item.state && (item.state.timesWatched > 0 || item.state.flaggedWatched > 0)));
    const byType = {};
    watched.forEach((item) => {
        const type = ['movie', 'series', 'tv'].indexOf(item.type) !== -1 ? item.type : 'other';
        byType[type] = byType[type] || { titles: 0, hours: 0 };
        byType[type].titles += 1;
        byType[type].hours += watchedMs(item) / HOUR_MS;
    });

    // Last 12 months, by the month each title was last watched.
    const months = [];
    for (let index = 0; index < 12; index += 1) {
        const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
        months.push({ key: monthKey(date), date, titles: 0, hours: 0 });
    }
    let thisYear = 0;
    watched.forEach((item) => {
        const last = new Date(item.state ? item.state.lastWatched : NaN);
        if (Number.isNaN(last.getTime())) return;
        if (last.getFullYear() === now.getFullYear()) thisYear += 1;
        const month = months.find(({ key }) => key === monthKey(last));
        if (month) {
            month.titles += 1;
            month.hours += watchedMs(item) / HOUR_MS;
        }
    });

    const top = watched
        .filter((item) => watchedMs(item) > 0)
        .sort((a, b) => watchedMs(b) - watchedMs(a))
        .slice(0, 10)
        .map((item) => ({ id: item._id, name: item.name, type: item.type, poster: item.poster || null, hours: watchedMs(item) / HOUR_MS }));

    return {
        titles: watched.length,
        completed: watched.filter((item) => item.state && (item.state.timesWatched > 0 || item.state.flaggedWatched > 0)).length,
        hours: watched.reduce((sum, item) => sum + watchedMs(item), 0) / HOUR_MS,
        thisYear,
        byType,
        months,
        top,
    };
};

export const formatHours = (hours) => {
    if (hours >= 10) return `${Math.round(hours)} h`;
    if (hours >= 1) return `${hours.toFixed(1)} h`;
    return `${Math.round(hours * 60)} min`;
};
