// Which seasonal theme (Christmas, New Year...) is in season on a date: the
// same dates as @stremio/themes, which the web fork uses.
const seasonalThemes = require('./seasonalThemes');

// Days around Easter Sunday, the western or the orthodox one.
const nearEaster = (date, from, until) => {
    const year = date.getFullYear();
    const century = Math.floor(year / 100);
    const correction = century - Math.floor(century / 4);
    const cycle = year % 19;
    const moon = (19 * cycle + 15 + correction - Math.floor((8 * century + 13) / 25)) % 30;
    const western = moon - Number(moon === 29 || (moon === 28 && cycle > 10));
    const orthodox = (19 * cycle + 15) % 30 + correction - 2;
    const marchDay = (Date.UTC(year, date.getMonth(), date.getDate()) - Date.UTC(year, 2, 0)) / 864e5;
    return [western, orthodox].some((offset) => {
        const sunday = 28 + offset - (year + Math.floor(year / 4) + offset + 2 - correction) % 7;
        return marchDay >= sunday + from && marchDay <= sunday + until;
    });
};

const inSeason = ({ event, from, until }, date) => {
    if (event === 'easter') return nearEaster(date, from, until);
    const today = (date.getMonth() + 1) * 100 + date.getDate();
    // New Year's goes over the end of the year.
    return from <= until ? today >= from && today <= until : today >= from || today <= until;
};

const seasonalId = (date) => {
    const theme = seasonalThemes.find(({ season }) => inSeason(season, date));
    return theme ? theme.id : null;
};

module.exports = { seasonalId };
