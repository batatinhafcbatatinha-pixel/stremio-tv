// Copyright (C) 2017-2026 Smart code 203358507

// "Vila da Folha": an original drawing of a ninja village under a cliff with
// carved faces, a ramen stand in front, flags in the wind and leaves falling.
// Drawn in a 1920×1080 frame that covers the screen. The big parts are static
// pictures; only small pieces move, each in its own layer, with transform and
// opacity only, so a TV's GPU keeps up. Colors come from CSS variables, which
// change with the time of day (day, sunset, night).

import React from 'react';
import classnames from 'classnames';
import styles from './LeafVillage.less';

const W = 1920;
const H = 1080;

// Position of a piece in frame units, as percentages of the frame.
const box = (x, y, w, h) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` });

const fill = (name) => ({ fill: `var(--lv-${name})` });
const stroke = (name, width) => ({ fill: 'none', stroke: `var(--lv-${name})`, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' });

// Same village on every screen.
const seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const ROOFS = ['roof1', 'roof2', 'roof3', 'roof1', 'roof4', 'roof2'];

const village = () => {
    const random = seeded(7);
    const rows = [{ y: 712, scale: 0.5 }, { y: 752, scale: 0.64 }, { y: 806, scale: 0.8 }, { y: 872, scale: 1 }];
    const buildings = [];
    rows.forEach((row, depth) => {
        let x = -60 + random() * 50;
        while (x < W + 20) {
            const roll = random();
            const type = roll < 0.42 ? 'box' : roll < 0.8 ? 'round' : 'tank';
            const scale = row.scale * (0.85 + random() * 0.35);
            const w = (type === 'box' ? 150 : type === 'round' ? 104 : 62) * scale;
            const h = (type === 'box' ? 92 + random() * 70 : type === 'round' ? 120 + random() * 90 : 150) * scale;
            buildings.push({ type, x, y: row.y + random() * 8, w, h, scale, depth, roof: ROOFS[Math.floor(random() * ROOFS.length)], key: buildings.length });
            x += w * (0.62 + random() * 0.45);
        }
    });
    return buildings;
};

const BUILDINGS = village();

const Windows = ({ x, y, w, h, scale, columns }) => {
    const size = 11 * scale;
    const gap = w / columns;
    const items = [];
    for (let row = y + 18 * scale; row < y + h - 26 * scale; row += 30 * scale) {
        for (let column = 0; column < columns; column++) {
            items.push(<rect key={`${row}-${column}`} x={x + gap * column + (gap - size) / 2} y={row} width={size} height={size * 1.3} rx={2 * scale} style={fill('window')} />);
        }
    }
    return items;
};

const Building = ({ type, x, y, w, h, scale, roof }) => {
    const top = y - h;
    if (type === 'box') {
        const rise = 26 * scale;
        return (
            <g>
                <rect x={x} y={top} width={w} height={h} style={fill('wall')} />
                <rect x={x + w * 0.78} y={top} width={w * 0.22} height={h} style={fill('wall-shade')} />
                <Windows x={x} y={top} w={w * 0.78} h={h} scale={scale} columns={3} />
                <polygon points={`${x - 8 * scale},${top + 4 * scale} ${x + w + 8 * scale},${top + 4 * scale} ${x + w - 14 * scale},${top - rise} ${x + 14 * scale},${top - rise}`} style={fill(roof)} />
                <rect x={x - 8 * scale} y={top} width={w + 16 * scale} height={5 * scale} style={fill('roof-edge')} />
            </g>
        );
    }
    if (type === 'round') {
        return (
            <g>
                <rect x={x} y={top} width={w} height={h} style={fill('wall')} />
                <rect x={x} y={top} width={w * 0.22} height={h} style={fill('wall-light')} />
                <rect x={x + w * 0.72} y={top} width={w * 0.28} height={h} style={fill('wall-shade')} />
                <rect x={x} y={top + h * 0.35} width={w} height={14 * scale} style={fill('window')} />
                <rect x={x} y={top + h * 0.66} width={w} height={6 * scale} style={fill('wall-shade')} />
                <path d={`M${x - 6 * scale},${top + 2} Q${x + w / 2},${top - w * 0.95} ${x + w + 6 * scale},${top + 2} Z`} style={fill(roof)} />
                <path d={`M${x + w * 0.2},${top - w * 0.2} Q${x + w * 0.32},${top - w * 0.45} ${x + w * 0.5},${top - w * 0.46}`} style={stroke('roof-shine', 4 * scale)} />
                <rect x={x - 6 * scale} y={top} width={w + 12 * scale} height={6 * scale} style={fill('roof-edge')} />
            </g>
        );
    }
    const tank = h * 0.55;
    return (
        <g>
            <path d={`M${x + 8 * scale},${y} L${x + 14 * scale},${top + tank} M${x + w - 8 * scale},${y} L${x + w - 14 * scale},${top + tank} M${x + 10 * scale},${y - (h - tank) / 2} L${x + w - 10 * scale},${y - (h - tank) / 2}`} style={stroke('pole', 4 * scale)} />
            <rect x={x} y={top + 10 * scale} width={w} height={tank - 10 * scale} style={fill('tank')} />
            <ellipse cx={x + w / 2} cy={top + 10 * scale} rx={w / 2} ry={10 * scale} style={fill('tank-top')} />
            <rect x={x} y={top + tank * 0.45} width={w} height={5 * scale} style={fill('tank-band')} />
            <rect x={x + w * 0.7} y={top + 10 * scale} width={w * 0.3} height={tank - 10 * scale} style={fill('tank-shade')} />
        </g>
    );
};


const Sky = React.memo(() => (
    <svg className={styles['layer']} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={'none'}>
        <defs>
            <linearGradient id={'lv-sky'} x1={'0'} y1={'0'} x2={'0'} y2={'1'}>
                <stop offset={'0'} style={{ stopColor: 'var(--lv-sky1)' }} />
                <stop offset={'0.55'} style={{ stopColor: 'var(--lv-sky2)' }} />
                <stop offset={'0.75'} style={{ stopColor: 'var(--lv-sky3)' }} />
            </linearGradient>
            <radialGradient id={'lv-glow'}>
                <stop offset={'0'} style={{ stopColor: 'var(--lv-sun)', stopOpacity: 0.7 }} />
                <stop offset={'1'} style={{ stopColor: 'var(--lv-sun)', stopOpacity: 0 }} />
            </radialGradient>
        </defs>
        <rect width={W} height={H} fill={'url(#lv-sky)'} />
        <g className={styles['stars']}>
            {
                [[120, 90], [260, 210], [420, 60], [610, 150], [880, 70], [1020, 190], [1240, 110], [1390, 40], [1690, 230], [1810, 90], [330, 320], [760, 280], [1120, 300], [1480, 330]].map(([x, y]) => (
                    <circle key={`${x}-${y}`} cx={x} cy={y} r={x % 3 === 0 ? 2.4 : 1.6} fill={'#fff'} />
                ))
            }
        </g>
        <circle className={styles['sun']} cx={1560} cy={210} r={200} fill={'url(#lv-glow)'} />
        <circle className={styles['sun']} cx={1560} cy={210} r={58} style={fill('sun')} />
        <g className={styles['moon']}>
            <circle cx={1580} cy={170} r={46} fill={'#f4efd8'} />
            <circle cx={1600} cy={156} r={40} style={fill('sky1')} />
        </g>
        <path d={`M0,600 Q160,520 330,560 T700,540 T1080,560 T1460,530 T1920,560 V${H} H0 Z`} style={fill('far')} />
    </svg>
));

Sky.displayName = 'Sky';

// Anime-style cloud: a heap of round puffs with a darker belly.
const CLOUD = [[60, 110, 52], [130, 84, 66], [215, 70, 78], [300, 88, 62], [360, 112, 44], [180, 118, 56], [255, 120, 50]];

const Cloud = () => (
    <svg viewBox={'0 0 420 170'} className={styles['fit']}>
        {CLOUD.map(([x, y, r]) => <circle key={`b${x}`} cx={x} cy={y + 8} r={r} style={fill('cloud-shade')} />)}
        {CLOUD.map(([x, y, r]) => <circle key={`t${x}`} cx={x} cy={y} r={r - 3} style={fill('cloud')} />)}
        <path d={'M120,62 Q150,32 190,40'} style={stroke('cloud-line', 4)} />
    </svg>
);

// Four carved heads; each has its own hair, so the cliff reads as people.
const HAIR = [
    // spiky
    (x, y) => `M${x - 56},${y - 10} L${x - 70},${y - 52} L${x - 38},${y - 44} L${x - 34},${y - 86} L${x - 8},${y - 58} L${x + 6},${y - 96} L${x + 22},${y - 58} L${x + 50},${y - 84} L${x + 46},${y - 42} L${x + 74},${y - 48} L${x + 56},${y - 10} Z`,
    // long, parted
    (x, y) => `M${x - 60},${y + 70} Q${x - 70},${y - 70} ${x},${y - 72} Q${x + 70},${y - 70} ${x + 60},${y + 70} L${x + 44},${y + 70} Q${x + 40},${y - 30} ${x},${y - 40} Q${x - 40},${y - 30} ${x - 44},${y + 70} Z`,
    // tied up, with a forehead band
    (x, y) => `M${x - 56},${y - 6} Q${x - 58},${y - 66} ${x},${y - 70} Q${x + 58},${y - 66} ${x + 56},${y - 6} Z M${x - 18},${y - 70} Q${x},${y - 104} ${x + 18},${y - 70} Z`,
    // swept fringe
    (x, y) => `M${x - 58},${y + 10} Q${x - 66},${y - 70} ${x + 10},${y - 74} Q${x + 72},${y - 70} ${x + 58},${y - 4} Q${x + 20},${y - 44} ${x - 30},${y - 28} Q${x - 46},${y - 10} ${x - 58},${y + 10} Z`,
];

const Face = ({ x, y, hair }) => (
    <g>
        <ellipse cx={x + 8} cy={y + 84} rx={46} ry={12} style={fill('rock-shade')} />
        <path d={`M${x - 54},${y - 20} Q${x - 58},${y + 60} ${x},${y + 84} Q${x + 58},${y + 60} ${x + 54},${y - 20} Q${x},${y - 46} ${x - 54},${y - 20} Z`} style={fill('rock-light')} />
        <path d={`M${x + 30},${y - 24} Q${x + 52},${y + 30} ${x + 20},${y + 76} Q${x + 52},${y + 56} ${x + 54},${y - 20} Z`} style={fill('rock-shade')} />
        <path d={HAIR[hair](x, y)} style={fill('rock')} />
        {hair === 2 ? <rect x={x - 54} y={y - 14} width={108} height={14} rx={4} style={fill('rock-shade')} /> : null}
        <path d={`M${x - 34},${y + 6} L${x - 12},${y + 10} M${x + 12},${y + 10} L${x + 34},${y + 6}`} style={stroke('rock-dark', 5)} />
        <path d={`M${x - 30},${y + 22} Q${x - 22},${y + 18} ${x - 14},${y + 22} M${x + 14},${y + 22} Q${x + 22},${y + 18} ${x + 30},${y + 22}`} style={stroke('rock-dark', 4)} />
        <path d={`M${x + 2},${y + 28} L${x - 4},${y + 46} L${x + 6},${y + 48}`} style={stroke('rock-shade', 4)} />
        <path d={`M${x - 14},${y + 62} Q${x},${y + 66} ${x + 14},${y + 62}`} style={stroke('rock-dark', 4)} />
    </g>
);


const Cliff = React.memo(() => (
    <svg className={styles['layer']} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={'none'}>
        <path d={'M360,700 L450,520 Q500,420 580,390 L650,330 Q720,270 790,300 L860,260 Q930,220 1000,262 L1070,236 Q1150,214 1200,270 L1270,300 Q1340,330 1380,410 L1470,520 L1560,700 Z'} style={fill('rock')} />
        <path d={'M1200,270 L1270,300 Q1340,330 1380,410 L1470,520 L1560,700 L1400,700 Q1420,560 1330,440 Q1290,360 1200,270 Z'} style={fill('rock-shade')} />
        <path d={'M470,620 Q500,560 540,600 M1300,600 Q1330,540 1380,580 M560,470 L590,540 M1340,470 L1310,540'} style={stroke('rock-dark', 5)} />
        <Face x={640} y={420} hair={0} />
        <Face x={820} y={380} hair={1} />
        <Face x={1000} y={370} hair={2} />
        <Face x={1180} y={400} hair={3} />
        {/* forest at the foot of the cliff */}
        {
            Array.from({ length: 52 }, (_, index) => {
                const random = seeded(index + 40);
                const x = index * 38 + random() * 20;
                const r = 30 + random() * 26;
                return (
                    <g key={index}>
                        <circle cx={x} cy={668 + random() * 18} r={r} style={fill('tree')} />
                        <circle cx={x - r * 0.25} cy={652 + random() * 16} r={r * 0.6} style={fill('tree-light')} />
                    </g>
                );
            })
        }
    </svg>
));

Cliff.displayName = 'Cliff';

const Village = React.memo(() => (
    <svg className={styles['layer']} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={'none'}>
        <rect x={0} y={860} width={W} height={H - 860} style={fill('ground')} />
        <path d={'M0,940 Q700,900 1920,960 L1920,1080 L0,1080 Z'} style={fill('ground-light')} />
        {BUILDINGS.map(({ key, ...building }) => <Building key={key} {...building} />)}
        {/* poles of the flags, and the wires between roofs */}
        <path d={'M984,724 L984,560 M1316,700 L1316,520 M1622,760 L1622,596 M1810,800 L1810,640'} style={stroke('pole', 6)} />
        <path d={'M984,600 Q1150,650 1316,560 M1316,560 Q1470,640 1622,620 M1622,640 Q1720,690 1810,680'} style={stroke('wire', 2)} />
    </svg>
));

Village.displayName = 'Village';

// Painted signs (Japanese, part of the drawing: not interface text).
const NOREN = ['ラ', 'ー', 'メ', 'ン', '麺'];
const GAS = ['ガ', 'ス'];
const NOODLES = '麺';

// The ramen stand, after the one at the street corner in the references:
// tin roof, cloth curtains, stools at the counter, gas bottles at the side.
const Stand = React.memo(() => (
    <svg className={styles['layer']} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={'none'}>
        {/* upper floor and the tank on top */}
        <rect x={300} y={600} width={420} height={180} style={fill('stand-wall')} />
        <rect x={600} y={600} width={120} height={180} style={fill('stand-wall-shade')} />
        <rect x={340} y={636} width={120} height={70} rx={4} style={fill('stand-window')} />
        <rect x={490} y={636} width={90} height={70} rx={4} style={fill('stand-window')} />
        <path d={'M340,671 H460 M400,636 V706 M535,636 V706'} style={stroke('stand-frame', 4)} />
        <path d={'M300,728 H720 M320,728 V770 M370,728 V770 M420,728 V770 M470,728 V770 M520,728 V770 M570,728 V770 M620,728 V770 M670,728 V770'} style={stroke('stand-frame', 4)} />
        <polygon points={'280,606 740,606 700,560 320,560'} style={fill('tin')} />
        <rect x={500} y={470} width={78} height={110} rx={10} style={fill('tank')} />
        <ellipse cx={539} cy={472} rx={39} ry={10} style={fill('tank-top')} />
        <path d={'M500,520 H578 M500,548 H578'} style={stroke('tank-band', 4)} />
        <rect x={250} y={560} width={22} height={70} style={fill('pole')} />
        {/* ground floor */}
        <rect x={160} y={780} width={640} height={265} style={fill('stand-wall')} />
        <rect x={600} y={780} width={200} height={265} style={fill('stand-wall-shade')} />
        <path d={'M600,950 H800 M620,950 V1045 M650,950 V1045 M680,950 V1045 M710,950 V1045 M740,950 V1045 M770,950 V1045'} style={stroke('stand-frame', 3)} />
        <rect x={180} y={872} width={400} height={173} style={fill('inside')} />
        <rect x={180} y={872} width={400} height={173} style={fill('inside-glow')} className={styles['lit']} />
        <rect x={180} y={928} width={400} height={18} style={fill('counter')} />
        <rect x={180} y={946} width={400} height={8} style={fill('counter-shade')} />
        {[220, 290, 360, 430, 500].map((x) => (
            <g key={x}>
                <path d={`M${x},990 V1040`} style={stroke('stool-leg', 5)} />
                <ellipse cx={x} cy={988} rx={24} ry={7} style={fill('stool')} />
            </g>
        ))}
        <rect x={612} y={812} width={46} height={58} rx={2} transform={'rotate(-6 635 840)'} style={fill('paper')} />
        <rect x={680} y={850} width={40} height={52} rx={2} transform={'rotate(5 700 876)'} style={fill('paper')} />
        <path d={'M620,826 H648 M622,838 H644 M688,864 H712 M690,876 H708'} style={stroke('ink', 2)} />
        {/* gas bottles */}
        {[640, 712].map((x) => (
            <g key={x}>
                <rect x={x} y={900} width={60} height={145} rx={26} style={fill('gas')} />
                <rect x={x + 40} y={900} width={20} height={145} rx={10} style={fill('gas-shade')} />
                <text x={x + 30} y={980} textAnchor={'middle'} style={{ ...fill('gas-text'), fontSize: 26, fontWeight: 700 }}>{GAS[0]}</text>
                <text x={x + 30} y={1010} textAnchor={'middle'} style={{ ...fill('gas-text'), fontSize: 26, fontWeight: 700 }}>{GAS[1]}</text>
            </g>
        ))}
        {/* main roof, corrugated tin */}
        <polygon points={'120,796 840,796 790,712 170,712'} style={fill('tin')} />
        <path d={Array.from({ length: 34 }, (_, index) => `M${150 + index * 20},${714} L${132 + index * 20.6},${794}`).join(' ')} style={stroke('tin-line', 3)} />
        <rect x={118} y={792} width={724} height={10} style={fill('tin-edge')} />
    </svg>
));

Stand.displayName = 'Stand';

const NorenPanel = ({ text }) => (
    <svg viewBox={'0 0 80 100'} className={styles['fit']} preserveAspectRatio={'none'}>
        <path d={'M0,0 H80 V100 H0 Z'} style={fill('noren')} />
        <path d={'M0,0 H80 V8 H0 Z'} style={fill('noren-shade')} />
        <text x={40} y={66} textAnchor={'middle'} style={{ ...fill('noren-ink'), fontSize: 44, fontWeight: 700, fontFamily: 'serif' }}>{text}</text>
    </svg>
);


const Lantern = () => (
    <svg viewBox={'0 0 80 150'} className={styles['fit']}>
        <path d={'M40,0 V16'} style={stroke('ink', 3)} />
        <circle cx={40} cy={80} r={46} className={styles['lit']} style={fill('lantern-glow')} />
        <rect x={22} y={14} width={36} height={10} rx={3} style={fill('ink')} />
        <ellipse cx={40} cy={76} rx={34} ry={52} style={fill('lantern')} />
        <path d={'M10,56 Q40,62 70,56 M7,76 Q40,82 73,76 M10,96 Q40,102 70,96'} style={stroke('lantern-rib', 2)} />
        <rect x={22} y={124} width={36} height={10} rx={3} style={fill('ink')} />
        <text x={40} y={88} textAnchor={'middle'} style={{ ...fill('lantern-ink'), fontSize: 30, fontWeight: 700, fontFamily: 'serif' }}>{NOODLES}</text>
    </svg>
);

// A village flag: cream cloth with a leaf in a swirl.
const Flag = ({ color }) => (
    <svg viewBox={'0 0 120 76'} className={styles['fit']} preserveAspectRatio={'none'}>
        <path d={'M0,0 H120 L112,38 L120,76 H0 Z'} style={fill(color)} />
        <path d={'M0,0 H120 L116,18 H0 Z'} style={fill('flag-shade')} opacity={0.35} />
        <path d={'M52,40 m-16,0 a16,16 0 1,0 16,-16 a10,10 0 1,0 -10,10 M60,24 Q78,10 84,30 Q70,30 60,24 Z'} style={stroke('flag-mark', 4)} />
    </svg>
);


const Pennants = () => (
    <svg viewBox={'0 0 330 70'} className={styles['fit']} preserveAspectRatio={'none'}>
        <path d={'M0,4 Q165,40 330,4'} style={stroke('wire', 2)} />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
            const x = 18 + index * 40;
            const y = 4 + Math.sin((x / 330) * Math.PI) * 18;
            return <path key={index} d={`M${x - 14},${y} L${x + 14},${y} L${x},${y + 36} Z`} style={fill(index % 2 ? 'pennant1' : 'pennant2')} />;
        })}
    </svg>
);

// Leafy clumps: many small puffs per clump, dark below and light on top.
const FOLIAGE = (() => {
    const random = seeded(99);
    const clumps = [[90, 40, 70], [180, 100, 80], [270, 40, 70], [330, 130, 64], [420, 172, 70], [300, 250, 56], [30, 100, 56], [380, 60, 50]];
    const puffs = [];
    for (const tone of ['leaves-dark', 'leaves', 'leaves-light']) {
        clumps.forEach(([cx, cy, size]) => {
            const count = tone === 'leaves-light' ? 5 : 11;
            for (let index = 0; index < count; index++) {
                const angle = random() * Math.PI * 2;
                const distance = random() * size * (tone === 'leaves-light' ? 0.45 : 0.75);
                const lift = tone === 'leaves-dark' ? 8 : tone === 'leaves' ? -2 : -14;
                puffs.push([Math.round(cx + Math.cos(angle) * distance), Math.round(cy + Math.sin(angle) * distance * 0.7 + lift), Math.round(size * (0.22 + random() * 0.18)), tone]);
            }
        });
    }
    return puffs;
})();

// Branch at a top corner, framing the picture like the manga panel.
const Branch = () => (
    <svg viewBox={'0 0 520 360'} className={styles['fit']}>
        <path d={'M0,40 Q160,70 300,140 Q380,180 470,170'} style={stroke('bark', 16)} />
        <path d={'M180,90 Q230,40 300,30 M300,140 Q330,220 300,280'} style={stroke('bark', 9)} />
        {
            FOLIAGE.map(([x, y, r, tone]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} style={fill(tone)} />)
        }
    </svg>
);

const LEAF = 'M0,-12 C8,-8 9,6 0,12 C-9,6 -8,-8 0,-12 Z M0,-12 L0,12';

const Leaf = ({ index }) => {
    const random = seeded(index * 97 + 13);
    const style = {
        left: `${random() * 100}%`,
        '--fall': `${11 + random() * 9}s`,
        '--delay': `${-random() * 20}s`,
        '--drift': `${-140 + random() * 100}px`,
        '--spin': `${360 + random() * 540}deg`,
        '--swing': `${2.4 + random() * 2}s`,
        '--size': `${18 + random() * 16}px`,
    };
    return (
        <div className={styles['leaf']} style={style}>
            <svg viewBox={'-12 -14 24 28'} className={styles['leaf-shape']}>
                <path d={LEAF} style={{ ...fill(index % 3 === 0 ? 'falling2' : 'falling1'), stroke: 'var(--lv-falling-vein)', strokeWidth: 1.2 }} />
            </svg>
        </div>
    );
};


// Birds now and then.
const Birds = () => (
    <svg viewBox={'0 0 120 50'} className={styles['fit']}>
        {[[10, 20], [40, 8], [62, 26], [92, 14]].map(([x, y]) => <path key={x} d={`M${x},${y} q6,-7 12,0 q6,-7 12,0`} style={stroke('bird', 2.4)} />)}
    </svg>
);

const timeOfDay = (hour) => (hour >= 6 && hour < 16 ? 'day' : hour >= 16 && hour < 19 ? 'sunset' : 'night');

// How long after the last key a TV scene moves again.
const RESUME_AFTER_KEYS_MS = 900;

// `animated` false: the same picture, standing still (an option on the TV).
const LeafVillage = ({ className, tv, animated = true }) => {
    const rootRef = React.useRef(null);
    const leavesRef = React.useRef(null);
    const [time, setTime] = React.useState(() => timeOfDay(new Date().getHours()));

    // The picture follows the clock: day, sunset and night.
    React.useEffect(() => {
        const timer = setInterval(() => setTime(timeOfDay(new Date().getHours())), 5 * 60 * 1000);
        return () => clearInterval(timer);
    }, []);

    // Mouse or finger: the layers shift a little (depth), and a quick move
    // blows a gust through the leaves. Not on TVs, which have no pointer.
    React.useEffect(() => {
        if (tv) return undefined;
        const root = rootRef.current;
        let frame = 0;
        let last = null;
        let gustUntil = 0;
        const onMove = (event) => {
            const now = performance.now();
            if (last !== null) {
                const speed = Math.hypot(event.clientX - last.x, event.clientY - last.y) / Math.max(now - last.at, 1);
                if (speed > 2.2 && now > gustUntil && leavesRef.current) {
                    gustUntil = now + 1800;
                    const leaves = leavesRef.current;
                    leaves.style.setProperty('--gust', event.clientX > last.x ? '1' : '-1');
                    leaves.classList.remove(styles['gust']);
                    void leaves.offsetWidth;
                    leaves.classList.add(styles['gust']);
                }
            }
            last = { x: event.clientX, y: event.clientY, at: now };
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                root.style.setProperty('--px', ((last.x / window.innerWidth) * 2 - 1).toFixed(3));
                root.style.setProperty('--py', ((last.y / window.innerHeight) * 2 - 1).toFixed(3));
            });
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        return () => {
            window.removeEventListener('pointermove', onMove);
            if (frame) cancelAnimationFrame(frame);
        };
    }, [tv]);

    // TVs, moving: the scene holds still while the remote is in use and
    // picks up again a moment after the last key, so moving along the rows
    // gets the frames (the moving scene took the Samsung Home to ~16 fps).
    React.useEffect(() => {
        if (!tv || !animated) return undefined;
        const root = rootRef.current;
        let timer = 0;
        const onKey = () => {
            root.classList.add(styles['paused']);
            clearTimeout(timer);
            timer = setTimeout(() => root.classList.remove(styles['paused']), RESUME_AFTER_KEYS_MS);
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
            document.removeEventListener('keydown', onKey, true);
            clearTimeout(timer);
            root.classList.remove(styles['paused']);
        };
    }, [tv, animated]);

    // TVs: still unless the option is on. On an LG (webOS 23) the moving
    // scene dropped the Home to 10–23 fps and an arrow press took 0.5 s;
    // still, it keeps 59 fps. Moving, a TV gets fewer leaves than a PC.
    const leaves = !animated ? 0 : tv ? 6 : 14;

    return (
        <div ref={rootRef} className={classnames(className, styles['scene'], styles[time], { [styles['tv']]: tv, [styles['still']]: !animated })} aria-hidden={'true'}>
            <div className={styles['stage']}>
                <div className={styles['depth']} style={{ '--d': 0 }}><Sky /></div>
                <div className={styles['depth']} style={{ '--d': 3 }}>
                    <div className={classnames(styles['piece'], styles['cloud'])} style={box(60, 90, 500, 200)}><Cloud /></div>
                    <div className={classnames(styles['piece'], styles['cloud'], styles['slow'])} style={box(1150, 40, 620, 250)}><Cloud /></div>
                    <div className={classnames(styles['piece'], styles['cloud'])} style={box(640, 210, 330, 130)}><Cloud /></div>
                    <div className={classnames(styles['piece'], styles['birds'])} style={box(0, 180, 120, 50)}><Birds /></div>
                </div>
                <div className={styles['depth']} style={{ '--d': 7 }}><Cliff /></div>
                <div className={styles['depth']} style={{ '--d': 12 }}>
                    <Village />
                    <div className={classnames(styles['piece'], styles['flag'])} style={box(986, 562, 110, 70)}><Flag color={'flag'} /></div>
                    <div className={classnames(styles['piece'], styles['flag'], styles['late'])} style={box(1318, 522, 120, 76)}><Flag color={'flag2'} /></div>
                    <div className={classnames(styles['piece'], styles['flag'])} style={box(1624, 598, 104, 66)}><Flag color={'flag'} /></div>
                    <div className={classnames(styles['piece'], styles['pennants'])} style={box(1316, 556, 306, 64)}><Pennants /></div>
                </div>
                <div className={styles['depth']} style={{ '--d': 20 }}>
                    <Stand />
                    <div className={classnames(styles['piece'], styles['steam'])} style={box(232, 470, 60, 100)} />
                    <div className={classnames(styles['piece'], styles['steam'], styles['late'])} style={box(246, 470, 60, 100)} />
                    <div className={classnames(styles['piece'], styles['flag'], styles['late'])} style={box(722, 478, 96, 62)}><Flag color={'flag2'} /></div>
                    <div className={classnames(styles['piece'], styles['pole'])} style={box(716, 470, 7, 140)} />
                    {
                        NOREN.map((text, index) => (
                            <div key={text} className={classnames(styles['piece'], styles['noren'])} style={{ ...box(184 + index * 80, 800, 76, 94), '--n': index }}>
                                <NorenPanel text={text} />
                            </div>
                        ))
                    }
                    <div className={classnames(styles['piece'], styles['lantern'])} style={box(60, 800, 80, 150)}><Lantern /></div>
                </div>
                <div className={styles['depth']} style={{ '--d': 30 }}>
                    <div className={classnames(styles['piece'], styles['branch'])} style={box(-40, -30, 560, 380)}><Branch /></div>
                </div>
            </div>
            <div ref={leavesRef} className={styles['leaves']}>
                {Array.from({ length: leaves }, (_, index) => <Leaf key={index} index={index} />)}
            </div>
            <div className={styles['shade']} />
        </div>
    );
};


export default LeafVillage;
