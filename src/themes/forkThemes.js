// Copyright (C) 2017-2026 Smart code 203358507

// Themes that ship with the fork, in the same format as a theme from a link
// (docs/temas.md). No art from films or series: only colors, free fonts
// (Google Fonts) and the fork's own drawings that evoke them.

module.exports = [
    {
        id: 'cinema',
        name: 'Cinema',
        scheme: 'dark',
        base: 'vulcano',
        colors: {
            'background-color-primary': '#0b0406',
            'background-color-secondary': '#2b0710',
            'modal-background-color': '#16070b',
            'accent-background-color': '#c8102e',
            'action-background-color': '#a50d25',
            'filters-color': '#c8102e',
        },
        cards: { radius: '0.5rem' },
        theater: { curtain: '#8e0b1d', seat: '#a5122a', stage: '#070304' },
    },
    {
        id: 'amoled',
        name: 'AMOLED',
        scheme: 'dark',
        base: 'night',
        colors: {
            'background-color-primary': '#000000',
            'background-color-secondary': '#000000',
            'modal-background-color': '#0a0a0a',
            'surface-background-color': 'rgba(255, 255, 255, 0.08)',
            'accent-background-color': '#7b5bf5',
        },
        theater: { curtain: '#1c1c1c', seat: '#262626', stage: '#000000' },
    },
    {
        // Inspired by Naruto: ninja orange over night-village blue.
        id: 'shinobi',
        name: 'Shinobi',
        scheme: 'dark',
        base: 'night',
        colors: {
            'background-color-primary': '#060d1a',
            'background-color-secondary': '#10264a',
            'modal-background-color': '#0b1830',
            'surface-background-color': 'rgba(255, 140, 26, 0.08)',
            'accent-background-color': '#f57c00',
            'accent-foreground-color': '#140a00',
            'action-background-color': '#e65100',
            'action-foreground-color': '#ffffff',
            'filters-color': '#f57c00',
        },
        font: { family: 'Kanit' },
        cards: { radius: '0.25rem' },
        theater: { curtain: '#d35400', seat: '#1d3a6b', stage: '#050b16' },
    },
    {
        // Inspired by Naruto's village: an original animated drawing (cliff
        // with carved faces, ramen stand, flags, falling leaves), see
        // src/themes/scenes/LeafVillage.js. It follows the clock: day, sunset, night.
        id: 'vila-da-folha',
        name: 'Vila da Folha',
        scheme: 'dark',
        base: 'night',
        scene: 'vila-da-folha',
        colors: {
            'background-color-primary': '#0a1a2e',
            'background-color-secondary': '#1d3b5c',
            'modal-background-color': '#0e2036',
            'surface-background-color': 'rgba(10, 24, 44, 0.55)',
            'overlay-background-color': 'rgba(10, 24, 44, 0.6)',
            'accent-background-color': '#f57c00',
            'accent-foreground-color': '#140a00',
            'action-background-color': '#e65100',
            'action-foreground-color': '#ffffff',
            'filters-color': '#f57c00',
        },
        font: { family: 'Kanit' },
        cards: { radius: '0.4rem' },
        theater: { curtain: '#c4501a', seat: '#1d3a6b', stage: '#050b16' },
    },
    {
        // Inspired by The Matrix: green code on black.
        id: 'codigo',
        name: 'Código',
        scheme: 'dark',
        base: 'night',
        colors: {
            'background-color-primary': '#000000',
            'background-color-secondary': '#001a0a',
            'foreground-color-primary': '#c8ffd9',
            'foreground-color-secondary': '#5fd38a',
            'modal-background-color': '#000d05',
            'surface-background-color': 'rgba(0, 255, 102, 0.07)',
            'accent-background-color': '#00c853',
            'accent-foreground-color': '#001a0a',
            'action-background-color': '#00a844',
            'action-foreground-color': '#001a0a',
            'filters-color': '#00c853',
        },
        font: { family: 'Share Tech Mono' },
        cards: { radius: '0' },
        theater: { curtain: '#003d1a', seat: '#00521f', stage: '#000000' },
    },
];
