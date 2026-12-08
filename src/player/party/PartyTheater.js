// Copyright (C) 2017-2026 Smart code 203358507

// Watch party theater (ROADMAP P5): the film on a big screen between velvet
// curtains, the party in two staggered rows of seats seen from behind, and a
// wheel of reactions. Our own drawings (CSS and SVG); colors come from the
// theme (docs/temas.md).

import React from 'react';
import classnames from 'classnames';
import { t } from '../../common/i18n';
import { EMOTES, avatarLook, seatPeople, wheelStep } from './theaterModel';
import AvatarFigure from './AvatarFigure';
import AvatarEditor from './AvatarEditor';
import styles from './PartyTheater.less';

// Back on Samsung (10009) and LG (461) remotes.
const BACK_KEYS = new Set(['Escape', 'Backspace', 'GoBack', 'BrowserBack']);
const BACK_CODES = new Set([10009, 461]);

// Shading shared by every drawing: a lit sphere for heads and hair, a
// cylinder for bodies and seats. Overlays, so any base color works.
const Shading = () => (
    <svg className={styles['defs']} aria-hidden={true} focusable={false}>
        <defs>
            <radialGradient id={'pt-sphere'} cx={'0.4'} cy={'0.3'} r={'0.75'}>
                <stop offset={'0'} stopColor={'#fff'} stopOpacity={'0.32'} />
                <stop offset={'0.45'} stopColor={'#fff'} stopOpacity={'0'} />
                <stop offset={'1'} stopColor={'#000'} stopOpacity={'0.5'} />
            </radialGradient>
            <linearGradient id={'pt-cylinder'} x1={'0'} x2={'1'} y1={'0'} y2={'0'}>
                <stop offset={'0'} stopColor={'#000'} stopOpacity={'0.5'} />
                <stop offset={'0.35'} stopColor={'#fff'} stopOpacity={'0.1'} />
                <stop offset={'0.6'} stopColor={'#fff'} stopOpacity={'0'} />
                <stop offset={'1'} stopColor={'#000'} stopOpacity={'0.55'} />
            </linearGradient>
            <linearGradient id={'pt-seat'} x1={'0'} x2={'0'} y1={'0'} y2={'1'}>
                <stop offset={'0'} stopColor={'#fff'} stopOpacity={'0.22'} />
                <stop offset={'0.18'} stopColor={'#fff'} stopOpacity={'0'} />
                <stop offset={'1'} stopColor={'#000'} stopOpacity={'0.6'} />
            </linearGradient>
        </defs>
    </svg>
);

// Eyes and mouth of the flat faces on the wheel and above a reaction.
const FaceFeatures = ({ emote }) => {
    const happy = emote === 'funny' || emote === 'clap';
    return (
        <g className={styles['features']}>
            {
                happy || emote === 'love' ?
                    <g>
                        <circle cx={30} cy={66} r={6} className={styles['blush']} />
                        <circle cx={70} cy={66} r={6} className={styles['blush']} />
                    </g>
                    :
                    null
            }
            {
                happy ?
                    <path d={'M31 56q7-8 14 0M55 56q7-8 14 0'} className={styles['stroke']} />
                    : emote === 'love' ?
                        <path d={'M38 62l-7-7a4 4 0 0 1 7-5a4 4 0 0 1 7 5zM62 62l-7-7a4 4 0 0 1 7-5a4 4 0 0 1 7 5z'} className={styles['heart']} />
                        : emote === 'bored' ?
                            <g><ellipse cx={38} cy={57} rx={6} ry={6} className={styles['white']} /><ellipse cx={62} cy={57} rx={6} ry={6} className={styles['white']} /><circle cx={38} cy={59} r={3} className={styles['pupil']} /><circle cx={62} cy={59} r={3} className={styles['pupil']} /><path d={'M31 56h14M55 56h14'} className={styles['lid']} /></g>
                            :
                            <g>
                                <ellipse cx={38} cy={56} rx={6} ry={emote === 'wow' || emote === 'scared' ? 8.5 : 7} className={styles['white']} />
                                <ellipse cx={62} cy={56} rx={6} ry={emote === 'wow' || emote === 'scared' ? 8.5 : 7} className={styles['white']} />
                                <circle cx={38} cy={57} r={emote === 'scared' ? 2 : 3.4} className={styles['pupil']} />
                                <circle cx={62} cy={57} r={emote === 'scared' ? 2 : 3.4} className={styles['pupil']} />
                            </g>
            }
            {
                emote === 'angry' ? <path d={'M29 44l15 5M71 44l-15 5'} className={styles['stroke']} />
                    : emote === 'sad' ? <path d={'M30 48l14-5M70 48l-14-5'} className={styles['stroke']} />
                        : emote === 'wow' || emote === 'scared' ? <path d={'M30 42q8-5 15 0M55 42q7-5 15 0'} className={styles['stroke']} />
                            : null
            }
            {
                happy ? <path d={'M38 70h24q0 13-12 13q-12 0-12-13z'} className={styles['mouth']} />
                    : emote === 'love' ? <path d={'M40 72q10 8 20 0'} className={styles['stroke']} />
                        : emote === 'wow' ? <ellipse cx={50} cy={76} rx={5} ry={7} className={styles['mouth']} />
                            : emote === 'scared' ? <path d={'M39 77l4-3l4 3l3-3l4 3l4-3l4 3'} className={styles['stroke']} />
                                : emote === 'sad' || emote === 'angry' ? <path d={'M41 79q9-7 18 0'} className={styles['stroke']} />
                                    : <path d={'M42 76h16'} className={styles['stroke']} />
            }
            {emote === 'sad' ? <path d={'M66 63q-3 6 0 9q3-3 0-9z'} className={styles['tear']} /> : null}
        </g>
    );
};

// Small round face, as on the wheel and above someone who reacted.
const EmoteIcon = ({ emote }) => (
    <svg className={styles['icon']} viewBox={'0 0 100 100'} aria-hidden={true} focusable={false}>
        <circle cx={50} cy={50} r={44} className={styles['icon-face']} />
        <g transform={'translate(0 -6)'}><FaceFeatures emote={emote} /></g>
    </svg>
);

// The seat's back hides the body below the shoulders. Armrests both sides.
const Seat = ({ self }) => (
    <svg className={styles['seat']} viewBox={'0 0 120 100'} preserveAspectRatio={'none'} aria-hidden={true} focusable={false}>
        <path d={'M13 104L13 26C13 9 26 3 60 3C94 3 107 9 107 26L107 104Z'} className={styles['velvet']} />
        <path d={'M13 104L13 26C13 9 26 3 60 3C94 3 107 9 107 26L107 104Z'} fill={'url(#pt-seat)'} />
        <path d={'M13 104L13 26C13 9 26 3 60 3C94 3 107 9 107 26L107 104Z'} fill={'url(#pt-cylinder)'} opacity={0.7} />
        <path d={'M40 18V100M60 15V100M80 18V100'} className={styles['tuft']} />
        <path d={'M17 24C18 11 30 7 60 7C90 7 102 11 103 24'} className={styles['piping']} />
        <rect x={0} y={54} width={14} height={50} rx={4} className={styles['velvet']} />
        <rect x={0} y={54} width={14} height={50} rx={4} fill={'url(#pt-seat)'} />
        <rect x={106} y={54} width={14} height={50} rx={4} className={styles['velvet']} />
        <rect x={106} y={54} width={14} height={50} rx={4} fill={'url(#pt-seat)'} />
        <rect x={-1} y={51} width={16} height={7} rx={3.5} className={styles['armrest']} />
        <rect x={105} y={51} width={16} height={7} rx={3.5} className={styles['armrest']} />
        {
            self ?
                <g className={styles['self-mark']}>
                    <circle cx={57} cy={40} r={6} />
                    <path d={'M46 60C46 50 51 47 57 47C63 47 68 50 68 60Z'} />
                    <path d={'M70 37l2.4 4.9l5.4 0.8l-3.9 3.8l0.9 5.4l-4.8-2.6l-4.8 2.6l0.9-5.4l-3.9-3.8l5.4-0.8z'} />
                </g>
                :
                null
        }
    </svg>
);

// Nothing to do when the player does not offer the avatar editor.
const noop = () => undefined;

const ARM_CLASSES = { left: classnames(styles['arm'], styles['left']), right: classnames(styles['arm'], styles['right']) };

const Place = ({ index, person, self, ownAvatar, emote, emoteLabel }) => {
    // Your own seat shows your look right away, before the room echoes it back.
    const code = self && ownAvatar ? ownAvatar : person?.avatar;
    const look = React.useMemo(() => (person ? avatarLook(person.name, code) : null), [person, code]);
    return (
        <div className={classnames(styles['place'], index % 2 === 1 ? styles['front'] : styles['back'])} style={{ '--i': index, '--c': Math.floor(index / 2) }}>
            {
                person ?
                    <div className={classnames(styles['avatar'], emote && styles['reacting'], emote && styles[`emote-${emote}`])}>
                        <AvatarFigure
                            className={styles['figure']}
                            look={look}
                            emote={emote}
                            armClassName={ARM_CLASSES}
                            headClassName={styles['head']}
                        />
                        {
                            emote ?
                                <div key={emote} className={styles['pop']}>
                                    <EmoteIcon emote={emote} />
                                    <div className={styles['who']}>{self ? emoteLabel : `${person.name} · ${emoteLabel}`}</div>
                                </div>
                                :
                                null
                        }
                    </div>
                    :
                    null
            }
            <Seat self={self} />
        </div>
    );
};

const EmoteWheel = ({ onEmote, onClose }) => {
    const [selected, setSelected] = React.useState(0);
    const selectedRef = React.useRef(selected);
    selectedRef.current = selected;

    // Captures the keys before the player and the remote's spatial navigation.
    React.useEffect(() => {
        const onKeyDown = (event) => {
            let handled = true;
            if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') setSelected((index) => wheelStep(index, -1));
            else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') setSelected((index) => wheelStep(index, 1));
            else if (event.key === 'Enter' || event.key === ' ') onEmote(EMOTES[selectedRef.current]);
            else if (BACK_KEYS.has(event.key) || BACK_CODES.has(event.keyCode) || event.key === 'e' || event.key === 'E') onClose();
            else handled = false;
            if (handled) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [onEmote, onClose]);

    return (
        <div className={styles['wheel']} role={'menu'} aria-label={t('PARTY_EMOTES')}>
            {
                EMOTES.map((emote, index) => {
                    const angle = (index / EMOTES.length) * 2 * Math.PI - Math.PI / 2;
                    return (
                        <button
                            key={emote}
                            type={'button'}
                            role={'menuitem'}
                            tabIndex={-1}
                            aria-label={t(`PARTY_EMOTE_${emote.toUpperCase()}`)}
                            className={classnames(styles['slot'], { [styles['selected']]: index === selected })}
                            style={{ '--x': Math.cos(angle).toFixed(3), '--y': Math.sin(angle).toFixed(3) }}
                            onMouseEnter={() => setSelected(index)}
                            onClick={() => onEmote(emote)}>
                            <EmoteIcon emote={emote} />
                        </button>
                    );
                })
            }
            <div className={styles['center']}>{t(`PARTY_EMOTE_${EMOTES[selected].toUpperCase()}`)}</div>
        </div>
    );
};

const PartyTheater = ({ className, people, selfId, emotes, wheelOpen, onWheelToggle, onEmote, avatar = null, editorOpen = false, onEditorToggle = noop, onAvatarSave = noop }) => {
    const { row, hidden } = React.useMemo(() => seatPeople(people, selfId), [people, selfId]);
    const emoteOf = React.useMemo(() => new Map(emotes.map((item) => [item.id, item.emote])), [emotes]);
    const onClose = React.useCallback(() => onWheelToggle(false), [onWheelToggle]);
    const onEditorClose = React.useCallback(() => onEditorToggle(false), [onEditorToggle]);
    const selfName = React.useMemo(() => people.find((person) => person.id === selfId)?.name ?? '', [people, selfId]);
    const onPick = React.useCallback((emote) => {
        onEmote(emote);
        onWheelToggle(false);
    }, [onEmote, onWheelToggle]);
    // Back row first, so the front row is drawn over it.
    const order = React.useMemo(() => row.map((person, index) => ({ person, index })).sort((a, b) => (a.index % 2) - (b.index % 2)), [row]);

    return (
        <div className={classnames(className, styles['theater'])}>
            <Shading />
            <div className={styles['valance']} />
            <div className={classnames(styles['curtain'], styles['left'])} />
            <div className={classnames(styles['curtain'], styles['right'])} />
            <div className={styles['spill']} />
            <div className={classnames(styles['aisle'], styles['left'])} />
            <div className={classnames(styles['aisle'], styles['right'])} />
            <div className={styles['row']}>
                {
                    order.map(({ person, index }) => (
                        <Place
                            key={person ? `p${person.id}` : `s${index}`}
                            index={index}
                            person={person}
                            self={person !== null && person.id === selfId}
                            ownAvatar={avatar}
                            emote={person ? emoteOf.get(person.id) ?? null : null}
                            emoteLabel={person && emoteOf.has(person.id) ? t(`PARTY_EMOTE_${emoteOf.get(person.id).toUpperCase()}`) : ''}
                        />
                    ))
                }
                {hidden > 0 ? <div className={styles['more']}>{`+${hidden}`}</div> : null}
            </div>
            <div className={styles['shade']} />
            <button type={'button'} tabIndex={-1} className={styles['hint']} onClick={() => onWheelToggle(!wheelOpen)}>
                <span className={styles['key']} />
                {t('PARTY_EMOTES')}
            </button>
            <button type={'button'} tabIndex={-1} className={classnames(styles['hint'], styles['avatar-button'])} onClick={() => onEditorToggle(true)}>
                {t('PARTY_AVATAR')}
            </button>
            {wheelOpen && !editorOpen ? <EmoteWheel onEmote={onPick} onClose={onClose} /> : null}
            {editorOpen ? <AvatarEditor name={selfName} code={avatar ?? undefined} onSave={onAvatarSave} onCancel={onEditorClose} /> : null}
        </div>
    );
};

export default PartyTheater;
