// The sources worth listing: not those that would only end in an error.
const { bitrateMbps, typicalMbps } = require('./rank');

// What one seeder sends at best. A 25 GB film (36 Mbps) with 1 seeder got
// 0.1 MB/s; the number is generous so that only the hopeless ones go.
const SEEDER_MBPS = 8;
// The trackers asked may not be the torrent's own: with more than this listed
// by the addon it stays, at its place in the order.
const LISTED_FEW = 15;

// The picture, not the sound: a TV may play a sound it does not announce.
// "legacy" (XviD, DivX) plays on many TVs.
const noPicture = (issue) => issue === 'hdr:dv-only' || (issue.indexOf('codec:') === 0 && issue !== 'codec:legacy');

const tooFewSeeders = ({ stream, facts }, counted, runtimeMs) => {
    if (!stream.infoHash || facts.cached) return false;
    const seeders = counted[stream.infoHash.toLowerCase()];
    // Not counted now: the addon's number is not enough to hide it.
    if (typeof seeders !== 'number' || (facts.listedSeeders ?? facts.seeders ?? 0) > LISTED_FEW) return false;
    return seeders * SEEDER_MBPS < (bitrateMbps(facts, runtimeMs) ?? typicalMbps(facts.resolution ?? 480));
};

// analyzed: from rank.js. counted: liveSeeders.js. The source opened last
// shows its picture here if it ever did, but without seeders it goes too: it is
// "last" even when it never started. With no healthy torrent the weak ones stay.
const playableOnly = (analyzed, { server, counted = {}, runtimeMs = null }) => {
    const plays = analyzed.filter((item) => item.stream.lastUsed || server.transcodes || !item.issues.some(noPicture));
    const alive = plays.filter((item) => !tooFewSeeders(item, counted, runtimeMs));
    return alive.length > 0 ? alive : plays;
};

module.exports = { playableOnly };
