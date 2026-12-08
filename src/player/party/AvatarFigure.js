// Copyright (C) 2017-2026 Smart code 203358507

// A party member drawn as a soft 3D cartoon figure: big head, rounded
// shapes, light from above-left. Seen from behind while watching; turned to
// the camera with a face when reacting. Every part comes from the look
// (avatarModel.js). Our own drawing (SVG), no console art.
// Box: 200 x 260, head around (100, 98).

import React from 'react';

const toRgb = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
const mix = (hex, target, amount) => {
    const from = toRgb(hex);
    const to = toRgb(target);
    return `#${from.map((value, index) => Math.round(value + (to[index] - value) * amount).toString(16).padStart(2, '0')).join('')}`;
};
const light = (hex, amount) => mix(hex, '#ffffff', amount);
const dark = (hex, amount) => mix(hex, '#000000', amount);
const brightness = (hex) => toRgb(hex).reduce((sum, value) => sum + value, 0) / 765;
// Second clothing color; when it equals the first, a lighter or darker shade.
const accentOf = (look) => (look.accent === look.shirt ? (brightness(look.shirt) > 0.5 ? dark(look.shirt, 0.4) : light(look.shirt, 0.45)) : look.accent);

const FACES = {
    oval: 'M100 36C135 36 157 62 156 100C155 130 134 158 100 160C66 158 45 130 44 100C43 62 65 36 100 36Z',
    round: 'M100 38C138 38 159 64 159 100C159 136 134 160 100 160C66 160 41 136 41 100C41 64 62 38 100 38Z',
    square: 'M100 36C136 36 156 58 156 96C156 120 153 140 141 152C129 160 114 162 100 162C86 162 71 160 59 152C47 140 44 120 44 96C44 58 64 36 100 36Z',
    heart: 'M100 36C139 36 159 60 157 94C155 124 128 156 100 163C72 156 45 124 43 94C41 60 61 36 100 36Z',
    long: 'M100 30C134 30 152 56 152 96C152 132 132 164 100 167C68 164 48 132 48 96C48 56 66 30 100 30Z',
};

const BUILDS = {
    slim: { shoulders: 64, neck: 30, arm: 26 },
    medium: { shoulders: 76, neck: 38, arm: 30 },
    broad: { shoulders: 88, neck: 46, arm: 36 },
};

const NECKS = { short: 8, medium: 0, long: -9 };

// ---- Hair ----

const BACK_CAP = 'M40 100C38 52 64 30 100 30C136 30 162 52 160 100C160 124 152 142 140 152C126 145 74 145 60 152C48 142 40 124 40 100Z';
const SPIKY_CAP = 'M40 104C40 74 46 58 56 48L48 24L72 38L80 12L98 32L112 8L122 34L146 20L142 46C154 58 160 78 160 104C160 126 152 142 140 152C126 145 74 145 60 152C48 142 40 126 40 104Z';
const LONG_BACK = 'M36 98C34 50 62 26 100 26C138 26 166 50 164 98C166 150 170 196 176 232C150 246 50 246 24 232C30 196 34 150 36 98Z';
const WAVY_BACK = 'M36 98C34 50 62 26 100 26C138 26 166 50 164 98C172 130 160 152 170 180C180 205 166 220 176 238C150 250 50 250 24 238C34 220 20 205 30 180C40 152 28 130 36 98Z';
const BOB_BACK = 'M34 100C32 50 62 26 100 26C138 26 168 50 166 100C168 128 166 150 160 162C130 170 70 170 40 162C34 150 32 128 34 100Z';
const CURLS = [[56, 60], [74, 42], [100, 34], [126, 42], [144, 60], [156, 82], [44, 82], [40, 106], [160, 106], [46, 130], [154, 130], [62, 148], [84, 154], [116, 154], [138, 148], [72, 70], [100, 62], [128, 70], [80, 98], [120, 98], [100, 92], [76, 124], [124, 124], [100, 124]];
const AFRO_TEXTURE = [[60, 40], [100, 24], [140, 40], [44, 80], [156, 80], [50, 124], [150, 124], [80, 60], [120, 60], [100, 96], [76, 108], [124, 108], [100, 140]];

const BACK_STRANDS = 'M100 40C92 70 86 108 84 142M100 40C108 70 114 108 116 142M100 40C78 58 60 88 54 122M100 40C122 58 140 88 146 122M100 40C88 62 74 100 70 146M100 40C112 62 126 100 130 146';
const LONG_STRANDS = 'M100 34C90 80 86 160 84 236M100 34C110 80 114 160 116 236M100 34C74 60 56 130 50 232M100 34C126 60 144 130 150 232M100 34C82 76 68 160 66 236M100 34C118 76 132 160 134 236';
const MOHAWK_BACK = 'M86 22Q100 6 114 22L113 150Q100 156 87 150Z';

const Strands = ({ d, strand, shine }) => (
    <g fill={'none'} strokeLinecap={'round'}>
        <path d={d} stroke={strand} strokeWidth={2.2} opacity={0.55} />
        {shine ? <path d={d} stroke={shine} strokeWidth={1.4} opacity={0.35} transform={'translate(3 1)'} /> : null}
    </g>
);

const Curls = ({ list, fill, strand }) => list.map(([cx, cy]) => (
    <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={17} fill={fill} stroke={strand} strokeOpacity={0.35} strokeWidth={1.5} />
));

// Hair seen from behind.
const HairBack = ({ style, fill, strand, shine }) => {
    switch (style) {
        case 'long':
            return <g><path d={LONG_BACK} fill={fill} /><Strands d={LONG_STRANDS} strand={strand} shine={shine} /></g>;
        case 'wavy':
            return <g><path d={WAVY_BACK} fill={fill} /><Strands d={'M100 34C88 90 100 150 84 236M100 34C112 90 100 150 116 236M100 34C70 70 70 150 52 232M100 34C130 70 130 150 148 232'} strand={strand} shine={shine} /></g>;
        case 'bob':
            return <g><path d={BOB_BACK} fill={fill} /><Strands d={'M100 34C94 80 92 130 92 162M100 34C106 80 108 130 108 162M100 34C76 60 62 110 60 160M100 34C124 60 138 110 140 160'} strand={strand} shine={shine} /></g>;
        case 'spiky':
            return <g><path d={SPIKY_CAP} fill={fill} /><Strands d={BACK_STRANDS} strand={strand} shine={shine} /></g>;
        case 'curly':
            return <g><ellipse cx={100} cy={96} rx={58} ry={62} fill={fill} /><Curls list={CURLS} fill={fill} strand={strand} /></g>;
        case 'afro':
            return (
                <g>
                    <circle cx={100} cy={86} r={72} fill={fill} />
                    {AFRO_TEXTURE.map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={14} fill={'none'} stroke={strand} strokeOpacity={0.3} strokeWidth={2} />)}
                </g>
            );
        case 'buzz':
            return <path d={BACK_CAP} fill={fill} opacity={0.6} />;
        case 'bald':
            return <path d={'M66 52Q100 34 134 52'} fill={'none'} stroke={'#ffffff'} strokeOpacity={0.3} strokeWidth={5} strokeLinecap={'round'} />;
        case 'mohawk':
            return <g><path d={BACK_CAP} fill={fill} opacity={0.3} /><path d={MOHAWK_BACK} fill={fill} /><Strands d={'M100 20V148M93 24V146M107 24V146'} strand={strand} /></g>;
        case 'ponytail':
            return (
                <g>
                    <path d={'M86 140C70 178 78 222 100 244C122 222 130 178 114 140Z'} fill={fill} />
                    <Strands d={'M100 146C94 176 94 210 100 238M100 146C106 176 106 210 100 238'} strand={strand} shine={shine} />
                    <path d={BACK_CAP} fill={fill} />
                    <Strands d={BACK_STRANDS} strand={strand} shine={shine} />
                    <rect x={88} y={136} width={24} height={11} rx={5.5} fill={'#c8324a'} />
                </g>
            );
        case 'braids':
            return (
                <g>
                    {[150, 166, 182, 198, 214, 230].map((y, index) => (
                        <ellipse key={y} cx={100 + (index % 2 ? 2 : -2)} cy={y} rx={13 - index} ry={10} fill={fill} stroke={strand} strokeOpacity={0.4} />
                    ))}
                    <path d={BACK_CAP} fill={fill} />
                    <path d={'M100 32V146M80 36C82 80 86 120 90 146M120 36C118 80 114 120 110 146M62 50C66 90 74 124 82 148M138 50C134 90 126 124 118 148'} fill={'none'} stroke={strand} strokeWidth={2.4} opacity={0.6} />
                </g>
            );
        case 'pigtails':
            return (
                <g>
                    <path d={BACK_CAP} fill={fill} />
                    <path d={'M100 32V146'} stroke={strand} strokeWidth={2} opacity={0.6} />
                    <Strands d={BACK_STRANDS} strand={strand} shine={shine} />
                    <circle cx={38} cy={78} r={24} fill={fill} />
                    <circle cx={162} cy={78} r={24} fill={fill} />
                    <circle cx={50} cy={92} r={6} fill={'#e0a020'} />
                    <circle cx={150} cy={92} r={6} fill={'#e0a020'} />
                </g>
            );
        case 'bun':
            return (
                <g>
                    <path d={BACK_CAP} fill={fill} />
                    <Strands d={BACK_STRANDS} strand={strand} shine={shine} />
                    <circle cx={100} cy={36} r={27} fill={fill} />
                    <path d={'M84 30C92 18 110 18 116 30M80 42C92 52 110 52 120 40'} fill={'none'} stroke={strand} strokeWidth={2.2} opacity={0.6} />
                </g>
            );
        default:
            return <g><path d={BACK_CAP} fill={fill} /><Strands d={BACK_STRANDS} strand={strand} shine={shine} /></g>;
    }
};

// Hair behind the head when the face is turned to the camera.
const HairBehind = ({ style, fill }) => {
    switch (style) {
        case 'long':
            return <path d={LONG_BACK} fill={fill} />;
        case 'wavy':
            return <path d={WAVY_BACK} fill={fill} />;
        case 'bob':
            return <path d={BOB_BACK} fill={fill} />;
        case 'afro':
            return <circle cx={100} cy={86} r={72} fill={fill} />;
        case 'curly':
            return <ellipse cx={100} cy={92} rx={62} ry={60} fill={fill} />;
        default:
            return null;
    }
};

const SWEPT_FRINGE = 'M40 104C34 50 64 26 100 26C138 26 168 52 160 104C156 82 144 68 128 62C116 76 90 84 62 76C52 84 44 94 40 104Z';
const SHORT_FRINGE = 'M41 102C38 52 64 28 100 28C136 28 162 52 159 102C154 80 142 66 120 62Q100 70 80 62C58 66 46 80 41 102Z';
const PULLED_BACK = 'M42 98C40 54 66 30 100 30C134 30 160 54 158 98C150 70 128 56 100 56C72 56 50 70 42 98Z';
const SPIKY_FRINGE = 'M40 104C40 74 46 58 56 48L48 24L72 38L80 12L98 32L112 8L122 34L146 20L142 46C154 58 160 78 160 104C152 80 136 66 116 64C100 74 80 72 64 66C52 76 44 90 40 104Z';
const CENTER_PART = 'M38 108C34 52 64 28 100 28C136 28 166 52 162 108C156 80 140 62 106 56C104 50 100 44 100 44C98 50 96 54 94 56C60 62 44 80 38 108Z';
const SIDE_PANELS = 'M38 100C34 150 30 196 26 232L58 232C54 190 54 140 56 104ZM162 100C166 150 170 196 174 232L142 232C146 190 146 140 144 104Z';

// Hair seen from the front, over the forehead.
const HairFront = ({ style, fill, strand }) => {
    const lines = (d) => <path d={d} fill={'none'} stroke={strand} strokeWidth={2} strokeLinecap={'round'} opacity={0.5} />;
    switch (style) {
        case 'long':
            return <g><path d={SIDE_PANELS} fill={fill} /><path d={CENTER_PART} fill={fill} />{lines('M100 46C80 56 60 74 50 100M100 46C120 56 140 74 150 100')}</g>;
        case 'wavy':
            return (
                <g>
                    <path d={'M38 100C30 130 44 150 34 178C26 200 40 216 30 234L60 234C66 214 52 200 60 178C66 154 52 130 56 104ZM162 100C170 130 156 150 166 178C174 200 160 216 170 234L140 234C134 214 148 200 140 178C134 154 148 130 144 104Z'} fill={fill} />
                    <path d={CENTER_PART} fill={fill} />
                </g>
            );
        case 'bob':
            return (
                <g>
                    <path d={'M38 96C36 124 38 146 44 162L64 160C56 140 54 118 56 100ZM162 96C164 124 162 146 156 162L136 160C144 140 146 118 144 100Z'} fill={fill} />
                    <path d={'M38 104C36 50 64 26 100 26C136 26 164 50 162 104L160 82Q100 72 40 82Z'} fill={fill} />
                    {lines('M60 78V40M80 76V32M100 74V28M120 76V32M140 78V40')}
                </g>
            );
        case 'spiky':
            return <g><path d={SPIKY_FRINGE} fill={fill} />{lines('M80 20C84 40 86 56 84 68M112 14C112 36 110 54 108 68')}</g>;
        case 'curly':
            return <Curls list={CURLS.filter(([, cy]) => cy < 75).concat([[44, 92], [156, 92], [86, 52], [114, 52]])} fill={fill} strand={strand} />;
        case 'afro':
            return <path d={'M40 100C30 40 70 18 100 18C130 18 170 40 160 100C154 76 132 62 100 62C68 62 46 76 40 100Z'} fill={fill} />;
        case 'buzz':
            return <path d={PULLED_BACK} fill={fill} opacity={0.6} />;
        case 'bald':
            return <path d={'M70 50Q100 36 130 50'} fill={'none'} stroke={'#ffffff'} strokeOpacity={0.3} strokeWidth={5} strokeLinecap={'round'} />;
        case 'mohawk':
            return <g><path d={PULLED_BACK} fill={fill} opacity={0.3} /><path d={'M86 50L80 12Q100 -4 120 12L114 50Q100 44 86 50Z'} fill={fill} />{lines('M100 4V46')}</g>;
        case 'pigtails':
            return <g><circle cx={38} cy={78} r={24} fill={fill} /><circle cx={162} cy={78} r={24} fill={fill} /><path d={CENTER_PART} fill={fill} /></g>;
        case 'bun':
            return <g><circle cx={100} cy={30} r={27} fill={fill} /><path d={PULLED_BACK} fill={fill} />{lines('M100 34C84 40 66 54 56 76M100 34C116 40 134 54 144 76')}</g>;
        case 'ponytail':
        case 'braids':
            return <g><path d={PULLED_BACK} fill={fill} />{lines('M100 34V56M84 36C76 44 66 56 58 74M116 36C124 44 134 56 142 74')}</g>;
        case 'short':
            return <g><path d={SHORT_FRINGE} fill={fill} />{lines('M70 40C76 50 80 58 80 64M100 32V68M130 40C124 50 120 58 120 64')}</g>;
        default:
            return <g><path d={SWEPT_FRINGE} fill={fill} />{lines('M128 64C118 50 98 40 70 42M120 70C108 58 90 52 66 56')}</g>;
    }
};

// ---- Face ----

const LASH_HAIR = ['long', 'wavy', 'bob', 'ponytail', 'pigtails', 'bun', 'braids'];

const Eye = ({ x, look, emote, side }) => {
    const lid = dark(look.skin, 0.35);
    const lashes = LASH_HAIR.includes(look.hairStyle) || look.earrings !== 'none';
    if (emote === 'funny' || emote === 'clap') {
        return <path d={`M${x - 11} 104Q${x} 92 ${x + 11} 104`} fill={'none'} stroke={'#2b1d18'} strokeWidth={4} strokeLinecap={'round'} />;
    }
    if (emote === 'love') {
        return <path d={`M${x} 114l-12-12a7 7 0 0 1 12-9a7 7 0 0 1 12 9z`} fill={'#e8344e'} stroke={'#a3122b'} strokeWidth={1.5} />;
    }
    const wide = emote === 'wow' || emote === 'scared';
    const narrow = look.eyeShape === 'narrow' && !wide;
    const tall = (wide ? 13 : 10) * (narrow ? 0.7 : 1);
    const iris = (emote === 'scared' ? 4.5 : 7.8) * (narrow ? 0.85 : 1);
    const round = look.eyeShape === 'round';
    return (
        <g>
            {
                round ?
                    <ellipse cx={x} cy={104} rx={11} ry={tall * 1.15} fill={'#fbfbfb'} />
                    :
                    <path d={`M${x - 12} 106Q${x} ${106 - tall * 1.9} ${x + 12} 106Q${x} ${106 + tall * 1.2} ${x - 12} 106Z`} fill={'#fbfbfb'} />
            }
            <circle cx={x} cy={105} r={iris} fill={look.eyes} />
            <circle cx={x} cy={105} r={iris} fill={'none'} stroke={'#000'} strokeOpacity={0.35} strokeWidth={1.5} />
            <circle cx={x} cy={105} r={iris * 0.46} fill={'#140c08'} />
            <circle cx={x - 2.8} cy={101.5} r={2.4} fill={'#ffffff'} />
            {
                emote === 'bored' || emote === 'sad' ?
                    <path d={`M${x - 13} ${emote === 'bored' ? 104 : 100}Q${x} ${emote === 'bored' ? 100 : 94} ${x + 13} ${emote === 'bored' ? 104 : 100}V84H${x - 13}Z`} fill={look.skin} />
                    :
                    null
            }
            <path d={round ? `M${x - 12} 102Q${x} ${104 - tall * 2.4} ${x + 12} 102` : `M${x - 13} 106Q${x} ${106 - tall * 1.95} ${x + 13} 106`} fill={'none'} stroke={'#2a1a14'} strokeWidth={3} strokeLinecap={'round'} />
            <path d={`M${x - 11} ${106 - tall * 1.25}Q${x} ${106 - tall * 2.1} ${x + 11} ${106 - tall * 1.25}`} fill={'none'} stroke={lid} strokeWidth={1.8} strokeLinecap={'round'} opacity={0.6} />
            {lashes ? <path d={`M${x + side * 12} 105l${side * 6} -4M${x + side * 9} 100l${side * 5} -5`} stroke={'#1d1310'} strokeWidth={2.2} strokeLinecap={'round'} /> : null}
        </g>
    );
};

const Brows = ({ look, emote }) => {
    const width = { thick: 7.5, thin: 3, arched: 4.5 }[look.brows] || 5.5;
    const rest = look.brows === 'arched' ? 'M64 86Q74 72 90 80M110 80Q126 72 136 86' : 'M66 84Q78 78 90 82M110 82Q122 78 134 84';
    const shape = {
        angry: 'M64 80L90 90M136 80L110 90',
        sad: 'M66 86L90 80M134 86L110 80',
        scared: 'M66 80Q78 72 90 78M110 78Q122 72 134 80',
        wow: 'M66 78Q78 68 90 76M110 76Q122 68 134 78',
    }[emote] || rest;
    const color = look.hairStyle === 'bald' ? dark(look.skin, 0.55) : dark(look.hair, 0.25);
    return <path d={shape} fill={'none'} stroke={color} strokeWidth={width} strokeLinecap={'round'} />;
};

const Nose = ({ look }) => {
    const shadow = dark(look.skin, 0.3);
    switch (look.nose) {
        case 'round':
            return <g><ellipse cx={100} cy={122} rx={11} ry={9} fill={dark(look.skin, 0.1)} /><ellipse cx={97} cy={118} rx={4} ry={3.5} fill={'#ffffff'} opacity={0.35} /><path d={'M92 127Q94 124 96 127M104 127Q106 124 108 127'} fill={'none'} stroke={shadow} strokeWidth={2.4} strokeLinecap={'round'} /></g>;
        case 'pointed':
            return <g><path d={'M102 104L106 124Q100 130 94 126'} fill={'none'} stroke={shadow} strokeWidth={2.6} strokeLinecap={'round'} strokeLinejoin={'round'} /><path d={'M99 108L101 120'} stroke={'#ffffff'} strokeOpacity={0.35} strokeWidth={3} strokeLinecap={'round'} /></g>;
        case 'wide':
            return <g><path d={'M88 124Q90 116 96 118M112 124Q110 116 104 118'} fill={'none'} stroke={shadow} strokeWidth={2.4} strokeLinecap={'round'} /><path d={'M88 125Q100 132 112 125'} fill={'none'} stroke={shadow} strokeWidth={2.6} strokeLinecap={'round'} /><ellipse cx={99} cy={117} rx={3} ry={4} fill={'#ffffff'} opacity={0.35} /></g>;
        default:
            return <g><ellipse cx={100} cy={122} rx={8} ry={7} fill={dark(look.skin, 0.12)} opacity={0.6} /><path d={'M93 125Q100 131 107 125'} fill={'none'} stroke={shadow} strokeWidth={2.6} strokeLinecap={'round'} /><ellipse cx={98} cy={118} rx={3} ry={4} fill={'#ffffff'} opacity={0.4} /></g>;
    }
};

const RestingMouth = ({ look }) => {
    switch (look.mouth) {
        case 'full':
            return (
                <g>
                    <path d={'M82 139Q92 132 100 136Q108 132 118 139Q100 144 82 139Z'} fill={'#a9434e'} />
                    <path d={'M82 139Q100 156 118 139Q100 146 82 139Z'} fill={'#c45a66'} />
                    <path d={'M84 139Q100 145 116 139'} fill={'none'} stroke={'#5e1d24'} strokeWidth={2} strokeLinecap={'round'} />
                </g>
            );
        case 'thin':
            return <path d={'M86 141Q100 147 114 140'} fill={'none'} stroke={'#6e2228'} strokeWidth={3} strokeLinecap={'round'} />;
        default:
            return (
                <g>
                    <path d={'M84 139Q100 152 116 139Q100 146 84 139Z'} fill={'#b9505a'} />
                    <path d={'M84 139Q100 146 116 139'} fill={'none'} stroke={'#6e2228'} strokeWidth={2.4} strokeLinecap={'round'} />
                </g>
            );
    }
};

const Mouth = ({ look, emote }) => {
    switch (emote) {
        case 'funny':
        case 'clap':
            return (
                <g>
                    <path d={'M78 134Q100 136 122 134Q120 160 100 162Q80 160 78 134Z'} fill={'#5c1a20'} />
                    <path d={'M80 135Q100 137 120 135L119 142Q100 144 81 142Z'} fill={'#ffffff'} />
                    <ellipse cx={100} cy={154} rx={11} ry={6} fill={'#e06a74'} />
                </g>
            );
        case 'love':
            return <path d={'M84 138Q100 150 116 138'} fill={'none'} stroke={'#7a2a2e'} strokeWidth={4} strokeLinecap={'round'} />;
        case 'wow':
            return <ellipse cx={100} cy={146} rx={9} ry={12} fill={'#5c1a20'} />;
        case 'scared':
            return (
                <g>
                    <path d={'M82 140H118V150H82Z'} fill={'#ffffff'} stroke={'#5c1a20'} strokeWidth={3} strokeLinejoin={'round'} />
                    <path d={'M90 140V150M100 140V150M110 140V150'} stroke={'#9a9a9a'} strokeWidth={1.5} />
                </g>
            );
        case 'sad':
        case 'angry':
            return <path d={'M84 150Q100 138 116 150'} fill={'none'} stroke={'#7a2a2e'} strokeWidth={4} strokeLinecap={'round'} />;
        case 'bored':
            return <path d={'M88 146H112'} stroke={'#7a2a2e'} strokeWidth={4} strokeLinecap={'round'} />;
        default:
            return <RestingMouth look={look} />;
    }
};

const MUSTACHE = 'M82 136Q91 127 100 133Q109 127 118 136Q109 139 100 136Q91 139 82 136Z';

const FacialHair = ({ look }) => {
    const fill = dark(look.hair, 0.1);
    switch (look.facialHair) {
        case 'stubble':
            return <path d={'M50 116C54 146 76 162 100 164C124 162 146 146 150 116C142 140 122 152 100 152C78 152 58 140 50 116ZM82 136Q100 128 118 136Q100 140 82 136Z'} fill={fill} opacity={0.28} />;
        case 'mustache':
            return <path d={MUSTACHE} fill={fill} />;
        case 'goatee':
            return <g><path d={MUSTACHE} fill={fill} /><path d={'M88 152Q100 170 112 152Q100 158 88 152Z'} fill={fill} /></g>;
        case 'beard':
            return <g><path d={'M46 108C48 140 72 168 100 170C128 168 152 140 154 108C150 128 136 146 120 150Q100 156 80 150C64 146 50 128 46 108Z'} fill={fill} /><path d={MUSTACHE} fill={fill} /></g>;
        default:
            return null;
    }
};

const Glasses = ({ look }) => {
    switch (look.glasses) {
        case 'round':
            return <g fill={'none'} stroke={'#3a2a1a'} strokeWidth={3}><circle cx={78} cy={104} r={15} /><circle cx={122} cy={104} r={15} /><path d={'M93 102Q100 97 107 102M63 100L46 98M137 100L154 98'} /></g>;
        case 'sun':
            return (
                <g>
                    <path d={'M60 92H96Q98 116 80 118Q62 116 60 92ZM104 92H140Q138 116 120 118Q102 116 104 92Z'} fill={'#111'} opacity={0.92} />
                    <path d={'M66 98L74 96M110 98L118 96'} stroke={'#fff'} strokeOpacity={0.5} strokeWidth={3} strokeLinecap={'round'} />
                    <path d={'M60 92H140M60 94L46 96M140 94L154 96'} stroke={'#111'} strokeWidth={3.5} fill={'none'} />
                </g>
            );
        case 'square':
            return <g fill={'none'} stroke={'#1b1b1b'} strokeWidth={3.5}><rect x={62} y={92} width={32} height={26} rx={7} /><rect x={106} y={92} width={32} height={26} rx={7} /><path d={'M94 102Q100 98 106 102M62 100L46 98M138 100L154 98'} /></g>;
        default:
            return null;
    }
};

const Earrings = ({ look }) => {
    switch (look.earrings) {
        case 'studs':
            return <g fill={'#f0cd5c'}><circle cx={44} cy={124} r={3.5} /><circle cx={156} cy={124} r={3.5} /></g>;
        case 'hoops':
            return <g fill={'none'} stroke={'#e6c04f'} strokeWidth={2.6}><circle cx={44} cy={132} r={8} /><circle cx={156} cy={132} r={8} /></g>;
        default:
            return null;
    }
};

// ---- Hats ----

const CROWN = 'M40 92C40 48 66 28 100 28C134 28 160 48 160 92Z';

const Hat = ({ look, turned }) => {
    const color = accentOf(look);
    const capFront = <g><path d={CROWN} fill={color} /><path d={'M100 30V90'} stroke={'#000'} strokeOpacity={0.2} strokeWidth={2} /><path d={'M34 92Q100 74 166 92Q168 106 100 104Q32 106 34 92Z'} fill={dark(color, 0.25)} /></g>;
    const capBack = <g><path d={CROWN} fill={color} /><path d={'M100 30V78'} stroke={'#000'} strokeOpacity={0.2} strokeWidth={2} /><path d={'M86 92Q100 72 114 92Z'} fill={dark(color, 0.55)} /><path d={'M84 88H116'} stroke={dark(color, 0.3)} strokeWidth={4} /></g>;
    switch (look.hat) {
        case 'beanie':
            return (
                <g>
                    <path d={CROWN} fill={light(color, 0.1)} />
                    <path d={'M38 84H162V100Q100 108 38 100Z'} fill={dark(color, 0.15)} />
                    <path d={'M60 86V100M76 86V102M92 86V104M108 86V104M124 86V102M140 86V100'} stroke={'#000'} strokeOpacity={0.2} strokeWidth={2} />
                    <circle cx={100} cy={26} r={10} fill={'#f2f2f2'} />
                </g>
            );
        case 'cap':
            return turned ? capFront : capBack;
        case 'backcap':
            return turned ? capBack : capFront;
        case 'headband':
            return <path d={'M40 82Q100 62 160 82L160 96Q100 76 40 96Z'} fill={color} />;
        case 'headphones':
            return (
                <g>
                    <path d={'M38 104C34 40 70 18 100 18C130 18 166 40 162 104'} fill={'none'} stroke={'#262626'} strokeWidth={8} />
                    <ellipse cx={40} cy={110} rx={12} ry={20} fill={'#2a2a2a'} stroke={color} strokeWidth={3} />
                    <ellipse cx={160} cy={110} rx={12} ry={20} fill={'#2a2a2a'} stroke={color} strokeWidth={3} />
                </g>
            );
        default:
            return null;
    }
};

// ---- Clothes ----

const bodyPath = (width) => `M${96 - width} 262C${96 - width} 204 ${100 - width * 0.55} 180 100 178C${100 + width * 0.55} 180 ${104 + width} 204 ${104 + width} 262Z`;

const sleeveOf = (look) => {
    if (look.top === 'tank') return 'skin';
    if (look.top === 'varsity' || look.top === 'overalls' || look.pattern === 'raglan') return 'accent';
    return 'cloth';
};

const PATTERNED = ['tee', 'vneck', 'sweater', 'tank', 'hoodie', 'jersey'];

const TopDetails = ({ look, build, turned, url, number, accent }) => {
    const width = build.shoulders;
    const shade = dark(look.shirt, 0.35);
    const crew = <path d={'M80 183Q100 194 120 183'} fill={'none'} stroke={look.pattern === 'raglan' ? accent : shade} strokeWidth={5} />;
    switch (look.top) {
        case 'vneck':
            return turned ? <path d={'M82 180L100 208L118 180'} fill={url('neck')} stroke={shade} strokeWidth={3} strokeLinejoin={'round'} /> : crew;
        case 'hoodie':
            return turned ?
                <g>
                    <path d={'M70 182Q100 214 130 182'} fill={'none'} stroke={shade} strokeWidth={5} />
                    <path d={'M90 200V232M110 200V232'} stroke={light(accent, 0.3)} strokeWidth={3} strokeLinecap={'round'} />
                    <path d={'M70 236Q100 232 130 236V258Q100 254 70 258Z'} fill={shade} opacity={0.35} />
                </g>
                :
                <g>
                    <path d={'M54 198C52 170 74 158 100 158C126 158 148 170 146 198C134 218 66 218 54 198Z'} fill={shade} />
                    <path d={'M62 194C64 174 80 166 100 166C120 166 136 174 138 194C126 208 74 208 62 194Z'} fill={url('cloth')} opacity={0.9} />
                    <path d={'M70 196C84 206 116 206 130 196'} fill={'none'} stroke={'#000'} strokeOpacity={0.25} strokeWidth={3} />
                </g>;
        case 'zip':
            return (
                <g>
                    <path d={'M78 174L82 192Q100 198 118 192L122 174Q100 182 78 174Z'} fill={shade} />
                    {turned ? <path d={'M100 194V262'} stroke={'#d8d8d8'} strokeWidth={3} /> : null}
                    <path d={`M${100 - width + 14} 212V262M${100 + width - 14} 212V262`} stroke={accent} strokeWidth={5} />
                </g>
            );
        case 'leather':
            return turned ?
                <g>
                    <path d={'M84 180L100 262L116 180Q100 190 84 180Z'} fill={'#f0f0f0'} />
                    <path d={'M80 178L96 222L86 230ZM120 178L104 222L114 230Z'} fill={shade} />
                    <path d={'M110 200L96 262'} stroke={'#cfcfcf'} strokeWidth={2.5} />
                    <path d={'M56 214Q66 206 78 210M144 214Q134 206 122 210'} fill={'none'} stroke={'#ffffff'} strokeOpacity={0.25} strokeWidth={3} />
                </g>
                :
                <g>
                    <path d={'M72 178Q100 194 128 178L132 192Q100 208 68 192Z'} fill={shade} />
                    <path d={'M60 220Q100 212 140 220'} fill={'none'} stroke={'#ffffff'} strokeOpacity={0.18} strokeWidth={4} />
                </g>;
        case 'shirt':
            return turned ?
                <g>
                    <path d={'M80 178L90 200L100 186ZM120 178L110 200L100 186Z'} fill={light(look.shirt, 0.3)} stroke={shade} strokeWidth={1.5} />
                    <path d={'M100 188V262'} stroke={shade} strokeWidth={1.5} />
                    {[204, 222, 240, 258].map((y) => <circle key={y} cx={100} cy={y} r={2.5} fill={light(look.shirt, 0.5)} />)}
                </g>
                :
                <path d={'M76 178Q100 192 124 178L126 188Q100 200 74 188Z'} fill={light(look.shirt, 0.25)} stroke={shade} strokeWidth={1.5} />;
        case 'sweater':
            return (
                <g>
                    <path d={'M78 182Q100 198 122 182'} fill={'none'} stroke={shade} strokeWidth={9} />
                    <path d={'M50 214V262M70 206V262M90 202V262M110 202V262M130 206V262M150 214V262'} stroke={'#000'} strokeOpacity={0.1} strokeWidth={3} />
                    <path d={`M${98 - width} 252H${102 + width}`} stroke={shade} strokeWidth={7} />
                </g>
            );
        case 'turtleneck':
            return (
                <g>
                    <rect x={100 - build.neck / 2 - 5} y={150} width={build.neck + 10} height={42} rx={12} fill={url('cloth')} />
                    <path d={`M${100 - build.neck / 2} 160H${100 + build.neck / 2}M${100 - build.neck / 2} 170H${100 + build.neck / 2}M${100 - build.neck / 2} 180H${100 + build.neck / 2}`} stroke={'#000'} strokeOpacity={0.15} strokeWidth={2} />
                </g>
            );
        case 'blouse':
            return (
                <g>
                    <path d={'M84 180Q74 198 98 196Q100 188 100 184ZM116 180Q126 198 102 196Q100 188 100 184Z'} fill={light(accent, 0.5)} stroke={dark(accent, 0.2)} strokeWidth={1.5} />
                    {turned ? <path d={'M100 196V262'} stroke={shade} strokeWidth={1.5} opacity={0.6} /> : null}
                </g>
            );
        case 'varsity':
            return (
                <g>
                    <path d={'M78 182Q100 196 122 182'} fill={'none'} stroke={accent} strokeWidth={8} />
                    <path d={'M78 182Q100 196 122 182'} fill={'none'} stroke={look.shirt} strokeWidth={2.5} />
                    {
                        turned ?
                            <g><circle cx={128} cy={214} r={13} fill={accent} /><path d={'M128 205l2.6 5.4l5.8 0.7l-4.3 4l1.1 5.8l-5.2-2.8l-5.2 2.8l1.1-5.8l-4.3-4l5.8-0.7z'} fill={look.shirt} /></g>
                            :
                            <path d={`M${98 - width} 254H${102 + width}`} stroke={accent} strokeWidth={6} />
                    }
                </g>
            );
        case 'jersey':
            return (
                <g>
                    <path d={'M80 182L100 200L120 182'} fill={'none'} stroke={accent} strokeWidth={5} />
                    <text x={100} y={turned ? 228 : 248} textAnchor={'middle'} fontSize={turned ? 22 : 44} fontWeight={800} fontFamily={'Arial, sans-serif'} fill={accent}>{number}</text>
                </g>
            );
        case 'overalls':
            return turned ?
                <g>
                    <path d={'M70 212H130V262H70Z'} fill={url('cloth')} />
                    <path d={`M${100 - width + 26} 186L76 214M${100 + width - 26} 186L124 214`} stroke={url('cloth')} strokeWidth={11} strokeLinecap={'round'} />
                    <circle cx={77} cy={216} r={3.5} fill={'#e0c050'} />
                    <circle cx={123} cy={216} r={3.5} fill={'#e0c050'} />
                    <path d={'M88 228H112V244H88Z'} fill={'none'} stroke={shade} strokeWidth={2} />
                </g>
                :
                <path d={`M${100 - width + 26} 186L128 262M${100 + width - 26} 186L72 262`} stroke={url('cloth')} strokeWidth={11} strokeLinecap={'round'} />;
        default:
            return crew;
    }
};

const Top = ({ look, build, turned, url, number }) => {
    const width = build.shoulders;
    const accent = accentOf(look);
    const pattern = !PATTERNED.includes(look.top) ? null : look.pattern === 'stripes' ?
        <path d={'M10 214H190M10 236H190M10 258H190'} stroke={accent} strokeWidth={9} opacity={0.9} clipPath={url('body')} />
        : look.pattern === 'logo' && turned ?
            <g><circle cx={128} cy={214} r={11} fill={accent} /><path d={'M128 206l2.4 5l5.4 0.6l-4 3.8l1 5.4l-4.8-2.6l-4.8 2.6l1-5.4l-4-3.8l5.4-0.6z'} fill={look.shirt} /></g>
            : null;
    const neckline = turned ? 'Q100 214' : 'Q100 196';
    return (
        <g>
            {
                look.top === 'tank' ?
                    <g>
                        <path d={bodyPath(width)} fill={url('skin')} />
                        <path d={`M${116 - width} 262V196Q${118 - width} 184 ${128 - width} 186${neckline} ${72 + width} 186Q${82 + width} 184 ${84 + width} 196V262Z`} fill={url('cloth')} />
                    </g>
                    :
                    <path d={bodyPath(width)} fill={url(look.top === 'overalls' ? 'accent' : 'cloth')} />
            }
            {pattern}
            <TopDetails look={look} build={build} turned={turned} url={url} number={number} accent={accent} />
        </g>
    );
};

const Arm = ({ side, x, build, className, skin, sleeve, bare }) => (
    <g className={className} style={{ transformOrigin: `${x}px 196px` }}>
        {bare ? null : <rect x={x - build.arm / 2} y={188} width={build.arm} height={50} rx={build.arm / 2} fill={sleeve} />}
        <rect x={x - build.arm / 2 + 4} y={bare ? 192 : 226} width={build.arm - 8} height={bare ? 68 : 34} rx={(build.arm - 8) / 2} fill={skin} />
        <ellipse cx={x} cy={266} rx={14} ry={15} fill={skin} />
        <ellipse cx={x - side * 12} cy={258} rx={5} ry={8} fill={skin} transform={`rotate(${side * 25} ${x - side * 12} 258)`} />
    </g>
);

const jerseyNumber = (look) => (Object.values(look).join('').split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) % 98) + 1;

const ClothGradient = ({ id, color }) => (
    <linearGradient id={id} x1={'0'} x2={'1'} y1={'0'} y2={'0'}>
        <stop offset={'0'} stopColor={dark(color, 0.42)} />
        <stop offset={'0.32'} stopColor={light(color, 0.12)} />
        <stop offset={'0.62'} stopColor={color} />
        <stop offset={'1'} stopColor={dark(color, 0.48)} />
    </linearGradient>
);

const AvatarFigure = ({ look, emote, className, armClassName, headClassName }) => {
    const id = React.useId().replace(/:/g, '');
    const turned = emote !== null && emote !== undefined;
    const url = (name) => `url(#${id}${name})`;
    const build = BUILDS[look.build] || BUILDS.medium;
    const lift = NECKS[look.neck] || 0;
    const sleeve = sleeveOf(look);
    const armX = build.shoulders - 18;
    return (
        <svg className={className} viewBox={'0 0 200 260'} aria-hidden={true} focusable={false}>
            <defs>
                <radialGradient id={`${id}skin`} cx={'0.38'} cy={'0.32'} r={'0.78'}>
                    <stop offset={'0'} stopColor={light(look.skin, 0.28)} />
                    <stop offset={'0.5'} stopColor={look.skin} />
                    <stop offset={'1'} stopColor={dark(look.skin, 0.3)} />
                </radialGradient>
                <radialGradient id={`${id}hair`} cx={'0.4'} cy={'0.22'} r={'0.85'}>
                    <stop offset={'0'} stopColor={light(look.hair, 0.32)} />
                    <stop offset={'0.45'} stopColor={look.hair} />
                    <stop offset={'1'} stopColor={dark(look.hair, 0.45)} />
                </radialGradient>
                <ClothGradient id={`${id}cloth`} color={look.shirt} />
                <ClothGradient id={`${id}accent`} color={accentOf(look)} />
                <linearGradient id={`${id}neck`} x1={'0'} x2={'0'} y1={'0'} y2={'1'}>
                    <stop offset={'0'} stopColor={dark(look.skin, 0.38)} />
                    <stop offset={'0.6'} stopColor={dark(look.skin, 0.1)} />
                </linearGradient>
                <radialGradient id={`${id}blush`}>
                    <stop offset={'0'} stopColor={'#ff6b7d'} stopOpacity={'0.38'} />
                    <stop offset={'1'} stopColor={'#ff6b7d'} stopOpacity={'0'} />
                </radialGradient>
                <clipPath id={`${id}body`}>
                    <path d={bodyPath(build.shoulders)} />
                </clipPath>
            </defs>
            <path d={`M${100 - build.neck / 2} ${140 + lift}H${100 + build.neck / 2}V184Q100 194 ${100 - build.neck / 2} 184Z`} fill={url('neck')} />
            <Top look={look} build={build} turned={turned} url={url} number={jerseyNumber(look)} />
            <Arm side={-1} x={100 - armX} build={build} className={armClassName && armClassName.left} skin={url('skin')} sleeve={url(sleeve)} bare={sleeve === 'skin'} />
            <Arm side={1} x={100 + armX} build={build} className={armClassName && armClassName.right} skin={url('skin')} sleeve={url(sleeve)} bare={sleeve === 'skin'} />
            <g transform={`translate(0 ${lift})`}>
                <g className={headClassName}>
                    {turned ? <HairBehind style={look.hairStyle} fill={url('hair')} /> : null}
                    <ellipse cx={44} cy={108} rx={11} ry={17} fill={url('skin')} />
                    <ellipse cx={156} cy={108} rx={11} ry={17} fill={url('skin')} />
                    <path d={'M42 100Q36 108 44 118M158 100Q164 108 156 118'} fill={'none'} stroke={dark(look.skin, 0.3)} strokeWidth={2.5} strokeLinecap={'round'} />
                    <path d={FACES[look.face] || FACES.oval} fill={url('skin')} />
                    {
                        turned ?
                            <g>
                                <ellipse cx={70} cy={130} rx={14} ry={9} fill={url('blush')} />
                                <ellipse cx={130} cy={130} rx={14} ry={9} fill={url('blush')} />
                                <FacialHair look={look} />
                                <Eye x={78} look={look} emote={emote} side={-1} />
                                <Eye x={122} look={look} emote={emote} side={1} />
                                <Brows look={look} emote={emote} />
                                <Nose look={look} />
                                <Mouth look={look} emote={emote} />
                                {emote === 'sad' ? <path d={'M124 118Q118 130 124 134Q130 130 124 118Z'} fill={'#8fd3ff'} stroke={'#4aa3e0'} strokeWidth={1} /> : null}
                                <Glasses look={look} />
                                <HairFront style={look.hairStyle} fill={url('hair')} strand={dark(look.hair, 0.35)} />
                            </g>
                            :
                            <g>
                                <HairBack style={look.hairStyle} fill={url('hair')} strand={dark(look.hair, 0.4)} shine={light(look.hair, 0.45)} />
                                {look.glasses !== 'none' ? <path d={'M34 100L54 102M166 100L146 102'} stroke={'#1b1b1b'} strokeWidth={3.5} strokeLinecap={'round'} /> : null}
                            </g>
                    }
                    <Earrings look={look} />
                    <Hat look={look} turned={turned} />
                    {/* Light from the screen catching the top of the head. */}
                    <path d={'M62 46Q100 22 138 46'} fill={'none'} stroke={'#e6ecff'} strokeWidth={3} strokeLinecap={'round'} opacity={0.22} />
                </g>
            </g>
        </svg>
    );
};

export default AvatarFigure;
