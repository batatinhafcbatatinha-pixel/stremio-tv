// Settings: one list, grouped. A row with choices opens a Picker; a switch
// flips on OK. Every change goes to the account through the core.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import { readVideoWidth, saveVideoWidth, widthOptions, readPreparation, savePreparation } from '../common/videoWidth';
import { readAutoFallback, saveAutoFallback } from '../common/sourceIntelligence/sourceQueue';
import { readSecondary, saveSecondary } from '../player/subtitlePriority';
import { TV_CACHE_CHOICES, DEFAULT_TV_CACHE, readTvCache, saveTvCache } from '../common/tizenServer';
import { LG_CACHE_MB, readLgCache, saveLgCache } from '../common/webosCache';
import Picker from '../components/Picker';
import SubtitlePreview from '../components/SubtitlePreview';
import { readChoice, saveChoice, DUBBED_FIRST, PORTUGUESE_ONLY } from '../common/sourceIntelligence/audioLanguages';
import { detectCapabilities } from '../common/sourceIntelligence';
import Icon from '../components/Icon';
import { go } from '../router';
import { t } from '../common/i18n';
import { readItems, computeStats, formatHours } from '../common/watchStats';
import { THEMES, currentTheme, setTheme, themeMotion, setThemeMotion, onThemeChange } from '../common/themes';
import { isUrlTheme } from '../themes/themeSpec';
import TextPrompt from '../components/TextPrompt';
import Dialog from '../components/Dialog';
import { companionServiceUrl } from '../common/companion';
import { canReadScenes, readTvMedia, saveTvMedia } from '../common/tvMedia';
import { TV_SERVER_URL, isTvServer, normalizeServerUrl, pcServerUrl, savePcServerUrl, onTvServerState } from '../common/tvServer';
import page from './Page.less';
import { COLOR_KEYS, KEY_ACTIONS, readColorKeys, saveColorKey } from '../common/colorKeys';
import { listExtensions, subscribeExtensions, prepareInstall, confirmInstall, setExtensionEnabled, removeExtension } from '../common/extensions/store';
import styles from './Settings.less';

const INTERFACE_LANGUAGES = [
    { value: 'pt-BR', label: 'Português (Brasil)' },
    { value: 'en-US', label: 'English' },
];

const MEDIA_LANGUAGES = [
    // Plain "por" means Brazilian Portuguese first (common/trackPrefs).
    { value: 'por', label: 'Português (Brasil)' },
    { value: 'pt-pt', label: 'Português (Portugal)' },
    { value: 'eng', label: 'English' },
    { value: 'spa', label: 'Español' },
    { value: 'fra', label: 'Français' },
    { value: 'ita', label: 'Italiano' },
    { value: 'deu', label: 'Deutsch' },
    { value: 'jpn', label: '日本語' },
];

// The web's SEEK_TIME_DURATIONS: what ←/→ jump in the player.
const SEEK_STEPS = [1000, 3000, 5000, 10000, 15000, 20000, 30000].map((ms) => ({ value: ms, label: `${ms / 1000} s` }));

// What this TV decodes itself; the rest is converted by the streaming
// server or loses HDR (the web's Configurações › Aparelho).
const FORMATS = [
    { key: 'avc', label: 'H.264 (AVC)', kind: 'video' },
    { key: 'hevc', label: 'H.265 (HEVC)', kind: 'video' },
    { key: 'av1', label: 'AV1', kind: 'video' },
    { key: 'vp9', label: 'VP9', kind: 'video' },
    { key: 'hdr', label: 'HDR10 / HLG', kind: 'hdr' },
    { key: 'dv', label: 'Dolby Vision', kind: 'hdr' },
    { key: 'ac3', label: 'Dolby Digital (AC-3)', kind: 'audio' },
    { key: 'eac3', label: 'Dolby Digital Plus (E-AC-3)', kind: 'audio' },
    { key: 'dts', label: 'DTS / DTS-HD', kind: 'audio' },
    { key: 'truehd', label: 'Dolby TrueHD / Atmos', kind: 'audio' },
];
const formatStatus = (caps, key, kind) => (caps[key] ? 'DIRECT' : kind === 'hdr' ? 'TONEMAP' : 'CONVERTED');

const SUBTITLES_SIZES = [75, 100, 125, 150, 175, 200, 250].map((size) => ({ value: size, label: `${size}%` }));
// Height of the subtitles above the bottom of the picture, in % (the account's
// subtitlesOffset, the same on the web).
// Pickers of these settings show a line of subtitles changing with the focus.
const SUBTITLE_STYLE_KEYS = ['subtitlesSize', 'subtitlesOffset', 'subtitlesTextColor', 'subtitlesBackgroundColor', 'subtitlesOutlineColor'];
const SUBTITLES_OFFSETS = [0, 5, 10, 15, 20, 25, 30, 40, 50].map((offset) => ({ value: offset, label: `${offset}%` }));

// Subtitle colours as the account keeps them (#RRGGBBAA, shared with the web
// and phone apps). A colour chosen elsewhere that is not listed shows as
// "Custom" and stays selectable.
const SUBTITLES_COLORS = {
    subtitlesTextColor: [
        ['#FFFFFFFF', 'COLOR_WHITE'], ['#FFFF00FF', 'COLOR_YELLOW'], ['#00FFFFFF', 'COLOR_CYAN'],
        ['#00FF00FF', 'COLOR_GREEN'], ['#FF8800FF', 'COLOR_ORANGE'], ['#000000FF', 'COLOR_BLACK'],
    ],
    subtitlesBackgroundColor: [
        ['#00000000', 'COLOR_NONE'], ['#00000080', 'COLOR_BLACK_TRANSLUCENT'], ['#000000FF', 'COLOR_BLACK'],
        ['#FFFFFF80', 'COLOR_WHITE_TRANSLUCENT'],
    ],
    subtitlesOutlineColor: [
        ['#000000FF', 'COLOR_BLACK'], ['#00000000', 'COLOR_NONE'], ['#FFFFFFFF', 'COLOR_WHITE'],
    ],
};
const sameColor = (a, b) => {
    const full = (value) => {
        const hex = String(value || '').trim().toUpperCase();
        return /^#[0-9A-F]{6}$/.test(hex) ? `${hex}FF` : hex;
    };
    return full(a) === full(b);
};
const colorOptions = (key, current) => {
    const options = SUBTITLES_COLORS[key].map(([value, label]) => ({ value, label: t(label) }));
    const listed = options.find((option) => sameColor(option.value, current));
    return { options: listed || !current ? options : options.concat({ value: current, label: t('COLOR_CUSTOM') }), selected: listed ? listed.value : current };
};

// Older profiles keep ISO 639-2 codes (eng, por) for the interface.
const SAME_LANGUAGE = { eng: 'en-US', por: 'pt-BR' };

const labelOf = (options, value) => {
    const option = options.find((candidate) => candidate.value === value || candidate.value === SAME_LANGUAGE[value]);
    return option ? option.label : (value ?? t('DEFAULT'));
};

const Row = ({ navKey, label, value, icon, toggle, onClick, dim }) => (
    <div className={classNames(styles.row, { [styles.dim]: dim })} data-nav-item={''} data-nav-key={navKey} onClick={onClick}>
        {icon ? <Icon name={icon} className={styles.icon} /> : null}
        <span className={styles.label}>{label}</span>
        {
            typeof toggle === 'boolean' ?
                <span className={classNames(styles.toggle, { [styles.on]: toggle })}><span className={styles.knob} /></span>
                :
                <span className={styles.value}>{value}</span>
        }
    </div>
);

const Section = ({ id, title, children, autofocus }) => (
    <section className={styles.section} data-nav-anchor={''}>
        <h2 className={styles.heading}>{title}</h2>
        <div className={styles.rows} data-nav={id} data-nav-autofocus={autofocus ? '' : undefined}>{children}</div>
    </section>
);

const Settings = ({ active, ctx }) => {
    const [prepare, setPrepare] = useState(readPreparation);
    const [tvMedia, setTvMedia] = useState(() => ({ frames: readTvMedia('frames'), xray: readTvMedia('xray'), subtitles: readTvMedia('subtitles'), intro: readTvMedia('intro') }));
    const [autoFallback, setAutoFallback] = useState(readAutoFallback);
    const [sourceChoices, setSourceChoices] = useState(() => [DUBBED_FIRST, PORTUGUESE_ONLY].map(readChoice));
    const [lgCache, setLgCache] = useState(readLgCache);
    const [cacheMiB, setCacheMiB] = useState(readTvCache);
    const [secondary, setSecondary] = useState(readSecondary);
    const server = useModelState({ model: 'streaming_server' });
    const caps = useMemo(() => detectCapabilities(), []);
    const [picker, setPicker] = useState(null);
    const [colorKeys, setColorKeys] = useState(readColorKeys);
    const [extensions, setExtensions] = useState(listExtensions);
    useEffect(() => subscribeExtensions(() => setExtensions(listExtensions().slice())), []);
    // An extension downloaded and waiting for approval.
    const [pending, setPending] = useState(null);
    const closePicker = useCallback(() => setPicker(null), []);
    const [theme, setThemeState] = useState(currentTheme);
    const [motion, setMotion] = useState(themeMotion);
    const [tvServer, setTvServer] = useState({ running: false, error: null });
    useEffect(() => onTvServerState(setTvServer), []);
    useEffect(() => onThemeChange((value) => {
        setThemeState(value);
        setMotion(themeMotion());
    }), []);
    // Text asked for: { key, title, hint, initial } and its last error.
    const [prompt, setPrompt] = useState(null);
    // Signing out takes an answer: one stray OK on the first row of the page
    // used to drop the account.
    const [askLogout, setAskLogout] = useState(false);
    const [promptError, setPromptError] = useState(null);
    const [promptBusy, setPromptBusy] = useState(false);
    const closePrompt = useCallback(() => {
        setPrompt(null);
        setPromptError(null);
        setPromptBusy(false);
    }, []);
    // Hours watched, read again each time the screen is shown.
    const watched = useMemo(() => (active ? formatHours(computeStats(readItems()).hours) : ''), [active]);

    const profile = ctx?.profile ?? null;
    const settings = profile?.settings ?? null;
    const user = profile?.auth?.user ?? null;
    if (settings === null) return <div className={page.page} />;

    const update = (changes) => core.dispatch({ action: 'Ctx', args: { action: 'UpdateSettings', args: { ...settings, ...changes } } });
    const choose = (key, title, options) => () => setPicker({ key, title, options, selected: SAME_LANGUAGE[settings[key]] && key === 'interfaceLanguage' ? SAME_LANGUAGE[settings[key]] : settings[key] });
    const widths = widthOptions(t);
    const width = readVideoWidth();
    const onPick = (value) => {
        if (picker.key === 'theme') {
            setTheme(value);
        } else if (picker.key === 'lgCache') {
            saveLgCache(value);
            setLgCache(readLgCache());
        } else if (picker.key === 'tvCache') {
            saveTvCache(value);
            setCacheMiB(readTvCache());
        } else if (picker.key === 'secondarySubtitles') {
            saveSecondary(value);
            setSecondary(readSecondary());
        } else if (picker.key === 'videoWidth') {
            saveVideoWidth(value);
        } else if (picker.key === 'extension-install') {
            if (value === 'install' && pending) confirmInstall(pending);
            setPending(null);
        } else if (picker.key.indexOf('extension:') === 0) {
            const id = picker.key.slice(10);
            if (value === 'on' || value === 'off') setExtensionEnabled(id, value === 'on');
            else if (value === 'remove') removeExtension(id);
        } else if (picker.key === 'serverKind') {
            if (value === 'tv') {
                update({ streamingServerUrl: TV_SERVER_URL });
            } else if (pcServerUrl()) {
                update({ streamingServerUrl: pcServerUrl() });
            } else {
                askPcAddress();
            }
        } else if (picker.key.indexOf('colorKey:') === 0) {
            saveColorKey(picker.key.slice(9), value);
            setColorKeys(readColorKeys());
        } else {
            update({ [picker.key]: value });
        }
    };

    const serverReady = server?.settings?.type === 'Ready';
    const onTv = isTvServer(settings.streamingServerUrl);
    // The PC's address comes filled in (the last one used, or the PC that
    // installed the app): OK keeps it, or it is edited.
    function askPcAddress() {
        setPrompt({ key: 'server', title: t('SERVER_PC_ADDRESS'), hint: t('SERVER_ADDRESS_HINT'), initial: pcServerUrl() || 'http://192.168.' });
    }
    const serverKinds = [
        { value: 'tv', label: t('SERVER_TV'), detail: t('SERVER_TV_DETAIL') },
        { value: 'pc', label: t('SERVER_PC'), detail: t('SERVER_PC_DETAIL') },
    ];
    const serverState = serverReady ? t('SERVER_ONLINE') : onTv && tvServer.error ? t('SERVER_TV_FAILED') : onTv && !tvServer.running ? t('SERVER_STARTING') : t('SERVER_OFFLINE');
    const onPromptSubmit = (value) => {
        if (prompt.key === 'server') {
            const url = normalizeServerUrl(value);
            if (url === null) {
                setPromptError(t('ADDRESS_INVALID'));
                return;
            }
            if (!isTvServer(url)) savePcServerUrl(url);
            update({ streamingServerUrl: url });
            closePrompt();
        } else if (prompt.key === 'extension') {
            setPromptBusy(true);
            prepareInstall(value).then((item) => {
                closePrompt();
                setPending(item);
                const permissions = item.manifest.permissions.map((permission) => t(`EXT_PERM_${permission.replace('.', '_')}`)).join(', ') || t('EXT_PERM_NONE');
                setPicker({
                    key: 'extension-install',
                    title: `${item.manifest.name} ${item.manifest.version}`,
                    options: [
                        { value: 'install', label: item.update ? t('EXT_UPDATE') : t('EXT_INSTALL'), detail: permissions },
                        { value: 'cancel', label: t('CANCEL') },
                    ],
                    selected: null,
                });
            }, (error) => {
                setPromptBusy(false);
                setPromptError(error.message);
            });
        } else if (prompt.key === 'companion') {
            try {
                if (value) window.localStorage.setItem('subgen.url', value.replace(/\/+$/, ''));
                else window.localStorage.removeItem('subgen.url');
            } catch (error) {
                // storage unavailable
            }
            closePrompt();
        }
    };
    const companion = companionServiceUrl(settings.streamingServerUrl);
    const subtitlesOptions = [{ value: null, label: t('OFF') }, ...MEDIA_LANGUAGES];

    return (
        <div className={page.page}>
            <div className={page.scroll} data-nav-scroll={'y'} data-nav-scroll-margin={'10'}>
                <div className={page.header}>
                    <h1 className={page.title}>{t('SETTINGS')}</h1>
                </div>
                <div className={styles.columns}>
                    <Section id={'settings-account'} title={t('ACCOUNT')}>
                        {
                            user ?
                                <Row navKey={'logout'} icon={'person'} label={user.email} value={t('SIGN_OUT')} onClick={() => setAskLogout(true)} />
                                :
                                <Row navKey={'login'} icon={'person-outline'} label={t('GUEST')} value={t('SIGN_IN')} onClick={() => go('/intro')} />
                        }
                        <Row navKey={'stats'} label={t('STATS')} value={watched} onClick={() => go('/stats')} />
                    </Section>
                    {/* The focus starts here, not on the account row: OK there signs out. */}
                    <Section id={'settings-interface'} title={t('INTERFACE')} autofocus={true}>
                        <Row navKey={'theme'} label={t('THEME')} value={theme.name} onClick={() => setPicker({ key: 'theme', title: t('THEME'), options: (isUrlTheme(theme.id) ? THEMES.concat([theme]) : THEMES).map((item) => ({ value: item.id, label: item.name })), selected: theme.id })} />
                        <Row navKey={'theme-motion'} label={t('THEME_MOTION')} toggle={motion} onClick={() => setThemeMotion(!motion)} />
                        {/* Typing a link on a remote is no way to pick a theme: it is
                            chosen on a phone or PC and the TV follows the account. */}
                        <Row navKey={'theme-link'} label={t('THEME_LINK')} value={isUrlTheme(theme.id) ? theme.name : t('THEME_LINK_ELSEWHERE')} dim={true} />
                        <Row navKey={'language'} label={t('LANGUAGE')} value={labelOf(INTERFACE_LANGUAGES, settings.interfaceLanguage)} onClick={choose('interfaceLanguage', t('LANGUAGE'), INTERFACE_LANGUAGES)} />
                    </Section>
                    <Section id={'settings-playback'} title={t('PLAYBACK')}>
                        <Row navKey={'prepareBeforePlay'} label={t('PREPARE_VIDEO')} toggle={prepare} onClick={() => { savePreparation(!prepare); setPrepare(readPreparation()); }} />
                        {canReadScenes() && Object.keys(tvMedia).map((name) => (
                            <Row key={name} navKey={`tv-${name}`} label={t(`TV_${name.toUpperCase()}`)} toggle={tvMedia[name]} onClick={() => {
                                saveTvMedia(name, !tvMedia[name]);
                                setTvMedia({ ...tvMedia, [name]: !tvMedia[name] });
                            }} />
                        ))}
                        <Row navKey={'videoWidth'} label={t('MAX_VIDEO_WIDTH')} value={labelOf(widths, width)} onClick={() => setPicker({ key: 'videoWidth', title: t('MAX_VIDEO_WIDTH'), options: widths, selected: width })} />
                        <Row navKey={'autoFallback'} label={t('SOURCE_AUTO_FALLBACK')} toggle={autoFallback} onClick={() => { saveAutoFallback(!autoFallback); setAutoFallback(readAutoFallback()); }} />
                        {[DUBBED_FIRST, PORTUGUESE_ONLY].map((key, i) => (
                            <Row key={key} navKey={key} label={t(key === DUBBED_FIRST ? 'DUBBED_FIRST' : 'PORTUGUESE_ONLY')} toggle={sourceChoices[i]} onClick={() => {
                                saveChoice(key, !sourceChoices[i]);
                                setSourceChoices([DUBBED_FIRST, PORTUGUESE_ONLY].map(readChoice));
                            }} />
                        ))}
                        <Row navKey={'binge'} label={t('AUTOPLAY_NEXT')} toggle={settings.bingeWatching} onClick={() => update({ bingeWatching: !settings.bingeWatching })} />
                        <Row navKey={'seek-step'} label={t('SEEK_STEP')} value={labelOf(SEEK_STEPS, settings.seekTimeDuration)} onClick={choose('seekTimeDuration', t('SEEK_STEP'), SEEK_STEPS)} />
                        <Row navKey={'audio'} label={t('AUDIO_LANGUAGE')} value={labelOf(MEDIA_LANGUAGES, settings.audioLanguage)} onClick={choose('audioLanguage', t('AUDIO_LANGUAGE'), MEDIA_LANGUAGES)} />
                        <Row navKey={'subtitles'} label={t('SUBTITLES_LANGUAGE')} value={labelOf(subtitlesOptions, settings.subtitlesLanguage)} onClick={choose('subtitlesLanguage', t('SUBTITLES_LANGUAGE'), subtitlesOptions)} />
                        <Row navKey={'secondarySubtitles'} label={t('SUBTITLES_SECOND_LANGUAGE')} value={labelOf(subtitlesOptions, secondary)} onClick={() => setPicker({
                            key: 'secondarySubtitles', title: t('SUBTITLES_SECOND_LANGUAGE'), selected: secondary,
                            options: subtitlesOptions.filter(option => !option.value || option.value !== settings.subtitlesLanguage),
                        })} />
                        <Row navKey={'size'} label={t('SUBTITLES_SIZE')} value={`${settings.subtitlesSize}%`} onClick={choose('subtitlesSize', t('SUBTITLES_SIZE'), SUBTITLES_SIZES)} />
                        <Row navKey={'subtitlesOffset'} label={t('SUBTITLES_OFFSET')} value={`${settings.subtitlesOffset ?? 5}%`} onClick={choose('subtitlesOffset', t('SUBTITLES_OFFSET'), SUBTITLES_OFFSETS)} />
                        {[['subtitlesTextColor', 'SUBTITLES_TEXT_COLOR'], ['subtitlesBackgroundColor', 'SUBTITLES_BACKGROUND_COLOR'], ['subtitlesOutlineColor', 'SUBTITLES_OUTLINE_COLOR']].map(([key, label]) => {
                            const { options, selected } = colorOptions(key, settings[key]);
                            return <Row key={key} navKey={key} label={t(label)} value={labelOf(options, selected)} onClick={() => setPicker({ key, title: t(label), options, selected })} />;
                        })}
                    </Section>
                    <Section id={'settings-extensions'} title={t('EXTENSIONS')}>
                        {extensions.map((item) => (
                            <Row
                                key={item.manifest.id}
                                navKey={`ext-${item.manifest.id}`}
                                label={item.manifest.name}
                                value={item.enabled ? t('EXT_ON') : t('EXT_OFF')}
                                dim={!item.enabled}
                                onClick={() => setPicker({
                                    key: `extension:${item.manifest.id}`,
                                    title: item.manifest.name,
                                    options: [{ value: 'on', label: t('EXT_ON') }, { value: 'off', label: t('EXT_OFF') }, { value: 'remove', label: t('EXT_REMOVE') }],
                                    selected: item.enabled ? 'on' : 'off',
                                })}
                            />
                        ))}
                        <Row navKey={'ext-install'} label={t('EXT_INSTALL_LINK')} value={extensions.length === 0 ? t('EXT_FROM_OTHER_DEVICES') : ''} onClick={() => setPrompt({ key: 'extension', title: t('EXT_INSTALL_LINK'), hint: t('EXT_LINK_HINT'), initial: 'https://' })} />
                    </Section>
                    <Section id={'settings-remote'} title={t('REMOTE_KEYS')}>
                        {COLOR_KEYS.map((color) => {
                            const options = KEY_ACTIONS.map((action) => ({ value: action, label: t(`KEY_ACTION_${action}`) }));
                            return <Row key={color} navKey={`key-${color}`} label={t(`KEY_${color}`)} value={labelOf(options, colorKeys[color])} onClick={() => setPicker({ key: `colorKey:${color}`, title: t(`KEY_${color}`), options, selected: colorKeys[color] })} />;
                        })}
                    </Section>
                    <Section id={'settings-server'} title={t('STREAMING_SERVER')}>
                        <Row
                            navKey={'server-kind'}
                            label={t('SERVER_KIND')}
                            value={onTv ? t('SERVER_TV') : t('SERVER_PC')}
                            onClick={() => setPicker({ key: 'serverKind', title: t('SERVER_KIND'), options: serverKinds, selected: onTv ? 'tv' : 'pc' })}
                        />
                        <Row
                            navKey={'server'}
                            label={settings.streamingServerUrl}
                            value={`${serverState} · ${t('RELOAD')}`}
                            onClick={() => core.dispatch({ action: 'StreamingServer', args: { action: 'Reload' } })}
                        />
                        {onTv && !window.tizen && !!window.PalmServiceBridge && <Row navKey={'lgCache'} label={t('LG_CACHE')} value={lgCache ? lgCache + ' MB' : t('LG_AUTO')} onClick={() => setPicker({
                            key: 'lgCache', title: t('LG_CACHE'), selected: lgCache,
                            options: LG_CACHE_MB.map((value) => ({
                                value, label: value ? value + ' MB' : t('LG_AUTO'), detail: value ? '' : t('TV_CACHE_DEFAULT'),
                            })),
                        })} />}
                        {onTv && !!window.tizen && <Row navKey={'tvCache'} label={t('TV_CACHE')} value={cacheMiB + ' MiB'} onClick={() => setPicker({
                            key: 'tvCache', title: t('TV_CACHE'), selected: cacheMiB,
                            options: TV_CACHE_CHOICES.map((value) => ({
                                value, label: value + ' MiB', detail: value === DEFAULT_TV_CACHE ? t('TV_CACHE_DEFAULT') : '',
                            })),
                        })} />}
                        <Row navKey={'server-address'} label={t('SERVER_PC_ADDRESS')} value={pcServerUrl() || t('CHANGE')} onClick={askPcAddress} />
                        <Row navKey={'server-about'} label={onTv ? t('SERVER_TV_DETAIL') : t('SERVER_PC_DETAIL')} value={''} dim={true} />
                        <Row navKey={'companion'} label={t('COMPANION')} value={companion || t('COMPANION_NONE')} onClick={() => setPrompt({ key: 'companion', title: t('COMPANION'), hint: t('COMPANION_HINT'), initial: companion || 'http://' })} />
                    </Section>
                    <Section id={'settings-device'} title={t('COMPAT_TITLE')}>
                        {FORMATS.map(({ key, label, kind }) => {
                            const status = formatStatus(caps, key, kind);
                            return <Row key={key} navKey={`compat-${key}`} label={label} value={t(`COMPAT_STATUS_${status}`)} dim={status !== 'DIRECT'} />;
                        })}
                    </Section>
                    <Section id={'settings-about'} title={t('ABOUT')}>
                        <Row navKey={'version'} label={t('VERSION')} value={process.env.VERSION} dim={true} />
                    </Section>
                </div>
            </div>
            <Dialog open={active && askLogout} title={t('SIGN_OUT_QUESTION')} confirm={t('SIGN_OUT')} cancel={t('CANCEL')} onConfirm={() => { setAskLogout(false); core.dispatch({ action: 'Ctx', args: { action: 'Logout' } }); }} onCancel={() => setAskLogout(false)} />
            <TextPrompt open={active && prompt !== null} title={prompt ? prompt.title : ''} hint={prompt ? prompt.hint : null} initial={prompt ? prompt.initial : ''} error={promptError} busy={promptBusy} onSubmit={onPromptSubmit} onCancel={closePrompt} />
            <Picker
                open={active && picker !== null}
                title={picker ? picker.title : ''}
                options={picker ? picker.options : []}
                selected={picker ? picker.selected : null}
                onSelect={onPick}
                onClose={closePicker}
                preview={picker && SUBTITLE_STYLE_KEYS.indexOf(picker.key) !== -1 ? (value) => (
                    <SubtitlePreview
                        size={picker.key === 'subtitlesSize' ? value : settings.subtitlesSize}
                        offset={picker.key === 'subtitlesOffset' ? value : settings.subtitlesOffset}
                        textColor={picker.key === 'subtitlesTextColor' ? value : settings.subtitlesTextColor}
                        backgroundColor={picker.key === 'subtitlesBackgroundColor' ? value : settings.subtitlesBackgroundColor}
                        outlineColor={picker.key === 'subtitlesOutlineColor' ? value : settings.subtitlesOutlineColor}
                    />
                ) : null}
            />
        </div>
    );
};

export default Settings;
