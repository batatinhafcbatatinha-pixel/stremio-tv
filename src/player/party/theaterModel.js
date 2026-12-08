// Copyright (C) 2017-2026 Smart code 203358507

// Theater view of a watch party: who sits where, how each avatar looks and
// which reactions exist. Pure, so it is testable; PartyTheater draws it.

const SEATS = 8;

// Same ids the companion service accepts (stremio-subgen party.EMOTES).
const EMOTES = ['funny', 'love', 'wow', 'scared', 'sad', 'angry', 'bored', 'clap'];

const { avatarLook } = require('./avatarModel');

const initials = (name) => {
    const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
    const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] || '?').slice(0, 2);
    return letters.toUpperCase();
};

// Seats from left to right: you in the middle, the others around you in join
// order, as in the Xbox party theater. Empty seats are null.
const seatPeople = (people, selfId, seats = SEATS) => {
    const self = people.find((person) => person.id === selfId) ?? null;
    const others = people.filter((person) => person !== self);
    const shown = self !== null ? [self, ...others].slice(0, seats) : others.slice(0, seats);
    const row = new Array(seats).fill(null);
    const middle = Math.floor((seats - 1) / 2);
    // Fill outwards from the middle: middle, right, left, right+1, left-1...
    const order = [middle];
    for (let step = 1; order.length < seats; step++) {
        if (middle + step < seats) order.push(middle + step);
        if (middle - step >= 0 && order.length < seats) order.push(middle - step);
    }
    shown.forEach((person, index) => {
        row[order[index]] = person;
    });
    return { row, hidden: Math.max(0, people.length - shown.length) };
};

// Next reaction on the wheel, going around.
const wheelStep = (index, delta) => (index + delta + EMOTES.length) % EMOTES.length;

module.exports = { SEATS, EMOTES, avatarLook, initials, seatPeople, wheelStep };
