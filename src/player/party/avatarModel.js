// Copyright (C) 2017-2026 Smart code 203358507

// Party avatars: every part a person can choose, a random-looking default
// from the name, and a short code ("look code") that travels with the party
// so everyone sees the same avatar. Pure, so it is testable.

const COLORS = {
    skin: ['#f9e0cc', '#f5d2b8', '#eec09c', '#e8b48f', '#d9a077', '#cf9670', '#b47b55', '#a8704d', '#8a5a3c', '#7c4f35', '#5a3726', '#3e261a'],
    hair: ['#161616', '#2a1c13', '#3c2414', '#4a2e1b', '#7b4a26', '#93401f', '#b8803f', '#e0c07e', '#f1e3c2', '#8d9196', '#d9d9d9', '#d0457f', '#3f6fd8', '#2fa66a', '#7a4fd0'],
    eyes: ['#2b1a10', '#4a2c1a', '#6b4a22', '#7a6a2a', '#3f6f9a', '#4f7a45', '#6b7a86'],
    cloth: ['#1f1f22', '#3d4147', '#8d9196', '#e6e2da', '#20304f', '#3a5f9e', '#2f7f8c', '#3b7d58', '#6c7a2c', '#c08a2a', '#d4682a', '#a33b3b', '#7a1f2e', '#d46a8c', '#5d4a8f', '#6b4a33'],
};

// Every part, in look-code order. `colors` names a palette above.
const PARTS = [
    { key: 'face', options: ['oval', 'round', 'square', 'heart', 'long'] },
    { key: 'skin', colors: 'skin' },
    { key: 'build', options: ['slim', 'medium', 'broad'] },
    { key: 'neck', options: ['short', 'medium', 'long'] },
    { key: 'hairStyle', options: ['short', 'swept', 'spiky', 'curly', 'afro', 'buzz', 'bald', 'mohawk', 'bob', 'long', 'wavy', 'ponytail', 'pigtails', 'bun', 'braids'] },
    { key: 'hair', colors: 'hair' },
    { key: 'eyeShape', options: ['almond', 'round', 'narrow'] },
    { key: 'eyes', colors: 'eyes' },
    { key: 'brows', options: ['soft', 'thick', 'thin', 'arched'] },
    { key: 'nose', options: ['button', 'round', 'pointed', 'wide'] },
    { key: 'mouth', options: ['soft', 'full', 'thin'] },
    { key: 'facialHair', options: ['none', 'stubble', 'mustache', 'goatee', 'beard'] },
    { key: 'top', options: ['tee', 'vneck', 'hoodie', 'zip', 'leather', 'shirt', 'sweater', 'turtleneck', 'tank', 'blouse', 'varsity', 'overalls', 'jersey'] },
    { key: 'pattern', options: ['plain', 'stripes', 'raglan', 'logo'] },
    { key: 'shirt', colors: 'cloth' },
    { key: 'accent', colors: 'cloth' },
    { key: 'glasses', options: ['none', 'round', 'square', 'sun'] },
    { key: 'hat', options: ['none', 'beanie', 'cap', 'backcap', 'headband', 'headphones'] },
    { key: 'earrings', options: ['none', 'studs', 'hoops'] },
];

const choices = (part) => (part.colors ? COLORS[part.colors] : part.options);

// Stable number from a name, so a person looks the same on every screen.
const hash = (text) => {
    let value = 0;
    for (const char of String(text)) value = (value * 31 + char.codePointAt(0)) >>> 0;
    return value;
};

// A different, well-mixed number per part of the same name.
const mixed = (value, salt) => {
    let result = (value ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
    result = Math.imul(result ^ (result >>> 16), 0x45d9f3b) >>> 0;
    result = Math.imul(result ^ (result >>> 16), 0x45d9f3b) >>> 0;
    return (result ^ (result >>> 16)) >>> 0;
};

// Defaults lean to everyday looks; rarer parts (sunglasses, dyed hair...)
// still show up now and then.
const WEIGHTS = {
    hair: [6, 6, 5, 5, 4, 3, 3, 3, 1, 2, 1, 1, 1, 1, 1],
    facialHair: [10, 2, 1, 1, 2],
    glasses: [10, 2, 2, 1],
    hat: [12, 2, 1, 1, 1, 1],
    earrings: [6, 2, 1],
    pattern: [6, 2, 2, 1],
};

const weighted = (number, weights) => {
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let rest = number % total;
    return weights.findIndex((weight) => (rest -= weight) < 0);
};

// Index of each part's choice, from a name.
const defaultIndexes = (name) => {
    const value = hash(name);
    return PARTS.map((part, salt) => {
        const number = mixed(value, salt);
        return WEIGHTS[part.key] ? weighted(number, WEIGHTS[part.key]) : number % choices(part).length;
    });
};

// Look code: one base-36 digit per part. Unknown or bad digits fall back to
// the name's default, so older and newer apps still understand each other.
const encodeLook = (indexes) => indexes.map((index) => index.toString(36)).join('');

const decodeLook = (code, name) => {
    const fallback = defaultIndexes(name);
    const text = typeof code === 'string' ? code : '';
    return PARTS.map((part, position) => {
        const index = parseInt(text.charAt(position), 36);
        return Number.isInteger(index) && index < choices(part).length ? index : fallback[position];
    });
};

const lookFromIndexes = (indexes) => Object.fromEntries(PARTS.map((part, position) => [part.key, choices(part)[indexes[position]]]));

const avatarLook = (name, code) => lookFromIndexes(decodeLook(code, name));

const randomIndexes = (random = Math.random) => PARTS.map((part) => Math.floor(random() * choices(part).length));

// This person's chosen look, kept on the device.
const AVATAR_KEY = 'party.avatar';

const savedAvatar = () => {
    try {
        const code = window.localStorage.getItem(AVATAR_KEY);
        return typeof code === 'string' && /^[0-9a-z]{1,40}$/.test(code) ? code : null;
    } catch {
        return null;
    }
};

const saveAvatar = (code) => {
    try {
        window.localStorage.setItem(AVATAR_KEY, code);
    } catch {
        // Private mode or full storage: the look still applies until the app closes.
    }
};

module.exports = { PARTS, COLORS, choices, defaultIndexes, encodeLook, decodeLook, lookFromIndexes, avatarLook, randomIndexes, savedAvatar, saveAvatar };
