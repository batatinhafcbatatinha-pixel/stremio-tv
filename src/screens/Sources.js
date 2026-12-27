// The sources of a movie or an episode: chips per addon, a sort, one row of
// sources with what each one is (4K, HDR, codec, size...). Enter plays; the
// ones after it in the list wait as fallbacks if it fails.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Chips from '../components/Chips';
import Card from '../components/Card';
import Button from '../components/Button';
import FilterButton from '../components/FilterButton';
import Picker from '../components/Picker';
import { Backdrop, HeroText } from '../components/Hero';
import { go } from '../router';
import { t } from '../common/i18n';
import { remainingOf } from '../common/endTime';
import { detectCapabilities, sourcesFor, analyzeAll, sortAnalyzed, chipsFor, runtimeMs, profileOfModel } from '../common/sourceIntelligence';
import useModelState from '../core/useModelState';
import { isTvServer } from '../common/serverAddress';
import { playableOnly } from '../common/sourceIntelligence/playable';
import { countSeeders, withLiveSeeders } from '../common/sourceIntelligence/liveSeeders';
import { audioLanguages, dubbedFirst, portugueseOnly, readChoice, DUBBED_FIRST, PORTUGUESE_ONLY } from '../common/sourceIntelligence/audioLanguages';
import { originalLanguage } from '../common/sourceIntelligence/originalLanguage';
import { hasPortugueseSubtitles } from '../common/portugueseSubtitles';
import { isAddonDisabled } from '../common/disabledAddons';
import { saveSourceQueue } from '../common/sourceIntelligence/sourceQueue';
import navigation from '../nav/navigation';
import styles from './Sources.less';

const ALL = 'all';
const SORT_KEY = 'tv.sourcesSort';
const SORTS = ['recommended', 'best', 'addon', 'quality', 'seeders', 'size', 'audio'];
// A popular movie has hundreds of sources (791 for one on Torrentio): only
// the cards up to a little past the focused one are in the page, so the
// screen opens and moves at once on the TV.
const INITIAL = 12;
const AHEAD = 10;

const savedSort = () => {
    try {
        const value = window.localStorage.getItem(SORT_KEY);
        return SORTS.indexOf(value) !== -1 ? value : 'recommended';
    } catch (error) {
        return 'recommended';
    }
};

// The second line of a source is its file name; the chips already say the
// rest, so one line is enough.
const lines = (stream) => (stream.description ?? stream.title ?? '').split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 1);

const navKeyOf = ({ addonName, stream }, index) => `${addonName}-${stream.infoHash ?? stream.url ?? index}-${stream.fileIdx ?? ''}`;

const preferredLanguages = () => {
    const language = (window.navigator.language || '').toLowerCase();
    return language.indexOf('pt') === 0 ? ['pt-BR', 'dual'] : [];
};

const Sources = ({ meta, videoId, groups, libraryItem }) => {
    const [addon, setAddon] = useState(ALL);
    // The server that will download decides the speed and what plays at all.
    const streamingServer = useModelState({ model: 'streaming_server' });
    const server = profileOfModel(streamingServer);
    const [sort, setSort] = useState(savedSort);
    const [picking, setPicking] = useState(false);
    const ready = useMemo(() => groups
        .filter((group) => group.content?.type === 'Ready')
        .map((group) => ({ ...group, content: { ...group.content, content: sourcesFor(group.content.content, detectCapabilities()) } }))
        .filter((group) => group.content.content.length > 0), [groups]);
    // No groups yet is loading too: the core lists the addons a moment after
    // the route changes, and "no sources" flashed in between.
    const loading = groups.length === 0 || groups.some((group) => group.content?.type === 'Loading');
    // The list takes the focus when its first source arrives, unless an
    // arrow was pressed since this video opened (the user is elsewhere).
    const movesAtOpen = useMemo(() => navigation.moves(), [videoId]);
    const [count, setCount] = useState(INITIAL);
    const rowRef = useRef(null);
    const [liveSeeders, setLiveSeeders] = useState({});
    const serverUrl = streamingServer && streamingServer.selected ? streamingServer.selected.transportUrl : null;
    useEffect(() => {
        const hashes = ready.flatMap((group) => group.content.content.map((stream) => stream.infoHash).filter(Boolean));
        // Not after the last addon: one took 14 s, with the dead sources listed.
        if (hashes.length === 0 || !isTvServer(serverUrl)) return undefined;
        let cancelled = false;
        countSeeders(serverUrl, hashes).then((counted) => !cancelled && setLiveSeeders(counted));
        return () => {
            cancelled = true;
        };
    }, [ready, serverUrl]);
    const [original, setOriginal] = useState(null);
    useEffect(() => {
        let cancelled = false;
        setOriginal(null);
        originalLanguage(meta.id).then((language) => !cancelled && setOriginal(language));
        return () => {
            cancelled = true;
        };
    }, [meta.id]);
    const ctx = useModelState({ model: 'ctx' });
    const addons = ctx && ctx.profile ? ctx.profile.addons : null;
    const onlyPortuguese = useMemo(() => readChoice(PORTUGUESE_ONLY), []);
    const [subtitles, setSubtitles] = useState(null);
    useEffect(() => {
        setSubtitles(null);
        if (!onlyPortuguese || !addons) return undefined;
        let cancelled = false;
        hasPortugueseSubtitles(addons.filter((item) => !isAddonDisabled(item.transportUrl)), meta.type, videoId || meta.id)
            .then((found) => !cancelled && setSubtitles(found));
        return () => {
            cancelled = true;
        };
    }, [onlyPortuguese, addons, meta.type, meta.id, videoId]);
    const listed = useMemo(() => {
        const entries = ready
            .flatMap((group) => group.content.content.map((stream) => ({ stream, addonName: group.addon.manifest.name, addonUrl: group.addon.transportUrl })));
        // The runtime gives each file's bitrate (best combination).
        const runtime = runtimeMs(meta && meta.runtime);
        const analyzed = analyzeAll(entries.map((entry) => entry.stream), detectCapabilities(), preferredLanguages(), { runtimeMs: runtime, server });
        return playableOnly(withLiveSeeders(analyzed, liveSeeders), { server, counted: liveSeeders, runtimeMs: runtime })
            .map((item) => ({ ...entries[item.index], item, audio: audioLanguages(entries[item.index].stream, original) }));
    }, [ready, meta, server.kind, server.transcodes, liveSeeders, original]);
    const watchable = useMemo(() => (onlyPortuguese ? portugueseOnly(listed, subtitles) : listed), [listed, onlyPortuguese, subtitles]);
    const streams = useMemo(() => {
        const entries = watchable.filter((entry) => addon === ALL || entry.addonUrl === addon);
        const byIndex = new Map(entries.map((entry) => [entry.item.index, entry]));
        const sorted = sortAnalyzed(entries.map((entry) => entry.item), sort).map((item) => ({
            ...byIndex.get(item.index),
            tags: chipsFor(item).map((chip) => (chip.translate ? { ...chip, label: t(chip.label) } : chip)),
        }));
        return readChoice(DUBBED_FIRST) ? dubbedFirst(sorted) : sorted;
    }, [watchable, addon, sort]);
    const streamsRef = useRef(streams);
    streamsRef.current = streams;

    const onOpen = useCallback((event) => {
        const entry = streamsRef.current[Number(event.currentTarget.getAttribute('data-index'))];
        const href = entry?.stream?.deepLinks?.player;
        if (!href) return;
        saveSourceQueue(videoId || meta.id, href, streamsRef.current.map((item) => ({ href: item.stream.deepLinks?.player, name: item.addonName })));
        go(href);
    }, [videoId, meta.id]);

    const pickSort = useCallback((value) => {
        setSort(value);
        setPicking(false);
        try {
            window.localStorage.setItem(SORT_KEY, value);
        } catch (error) {
            // storage unavailable
        }
    }, []);

    const video = Array.isArray(meta.videos) ? meta.videos.find((candidate) => candidate.id === videoId) : null;
    const kicker = video && typeof video.season === 'number' ?
        `${t('SEASON')} ${video.season}  ·  ${t('EPISODE_SHORT')} ${video.episode ?? ''}${video.title ? `  ·  ${video.title}` : ''}`
        :
        null;
    const heroItem = { ...meta, description: video?.overview || meta.description };
    const chips = [{ value: ALL, label: t('ALL') }].concat(ready
        .map((group) => ({ value: group.addon.transportUrl, name: group.addon.manifest.name, count: watchable.filter((entry) => entry.addonUrl === group.addon.transportUrl).length }))
        .filter((group) => group.count > 0 || group.value === addon)
        .map((group) => ({ value: group.value, label: `${group.name}  ${group.count}` })));
    const lastUsed = streams.findIndex((entry) => entry.stream.lastUsed === true);
    const shown = Math.max(count, lastUsed + AHEAD);
    const hasStreams = streams.length > 0;
    const sortable = watchable.length > 1;
    useLayoutEffect(() => {
        const element = rowRef.current;
        if (!element) return undefined;
        const onFocus = (event) => {
            const index = Number(event.target.getAttribute('data-index'));
            if (!Number.isNaN(index)) setCount((current) => Math.max(current, index + AHEAD));
        };
        element.addEventListener('navfocus', onFocus);
        return () => element.removeEventListener('navfocus', onFocus);
    }, [hasStreams, videoId]);
    // The seeders counted now bring sources in and reorder them: until an
    // arrow is pressed the focus stays on the best one, not on the card that
    // was the best a second before.
    const openingIndex = lastUsed === -1 ? 0 : lastUsed;
    const openingKey = hasStreams ? navKeyOf(streams[openingIndex], openingIndex) : null;
    const openedOn = useRef(null);
    useLayoutEffect(() => {
        const row = rowRef.current;
        const focused = navigation.current ? navigation.current.getAttribute('data-nav-key') : null;
        if (row && openedOn.current !== null && focused === openedOn.current && navigation.moves() === movesAtOpen) {
            const card = row.querySelector(`[data-index="${openingIndex}"]`);
            if (card) navigation.focus(card);
        }
        openedOn.current = openingKey;
    }, [openingKey]);
    const sortLabel = (value) => t(`SOURCES_SORT_${value.toUpperCase()}`);

    return (
        <div className={styles.sources}>
            <Backdrop url={video?.thumbnail && !meta.background ? video.thumbnail : meta.background} />
            <div className={styles.top}>
                <HeroText item={heroItem} kicker={kicker} remaining={remainingOf(libraryItem, videoId, runtimeMs(meta.runtime))} />
            </div>
            <div className={styles.tools}>
                {ready.length > 1 ? <div className={styles.chips}><Chips id={'addons'} options={chips} selected={addon} onSelect={setAddon} delay={300} /></div> : <div className={styles.chips} />}
                {/* Of all the addons: on the chip of one with a single source the
                    button went away, and → could not get to it. */}
                {sortable ?
                    <div className={styles.sort} data-nav={'sources-sort'}>
                        <FilterButton navKey={'sort'} className={styles.sortButton} label={t('SOURCES_SORT')} value={sortLabel(sort)} onClick={() => setPicking(true)} />
                    </div>
                    :
                    null}
            </div>
            {
                streams.length > 0 ?
                    // Keys: each branch is a new element, so the list is a
                    // fresh autofocus area for navigation (a reused div kept
                    // the "seen" mark of the empty state and focus went to
                    // the similar titles).
                    <div key={`sources-${videoId}`} ref={rowRef} className={styles.row} data-nav={'sources'} data-nav-autofocus={navigation.moves() === movesAtOpen ? '' : undefined} data-nav-throttle={'160'}>
                        <div className={styles.track} data-nav-scroll={'x'}>
                            {streams.slice(0, shown).map((entry, index) => (
                                <Card
                                    key={`${entry.addonName}-${entry.stream.infoHash ?? entry.stream.url ?? ''}-${entry.stream.fileIdx ?? ''}-${index}`}
                                    index={index}
                                    navKey={navKeyOf(entry, index)}
                                    badge={entry.addonName}
                                    flags={entry.audio}
                                    title={(entry.stream.name ?? '').replace(/\n/g, ' ')}
                                    lines={lines(entry.stream)}
                                    tags={entry.tags}
                                    isDefault={index === (lastUsed === -1 ? 0 : lastUsed)}
                                    wide={true}
                                    onClick={onOpen}
                                />
                            ))}
                        </div>
                    </div>
                    :
                    loading ?
                        // An area that holds the focus while sources load: with
                        // none, it went to the similar titles below for ~0.3 s
                        // (round 4) before the list took it.
                        <div key={'loading'} data-nav={'sources-loading'} data-nav-autofocus={''}>
                            <div className={styles.status} data-nav-item={''} data-nav-key={'loading'}>{t('LOADING_SOURCES')}</div>
                        </div>
                        :
                        <div key={'empty'} className={styles.empty} data-nav={'sources-empty'} data-nav-autofocus={''}>
                            <div className={styles.status}>{t(listed.length > 0 && watchable.length === 0 ? 'NO_PORTUGUESE_SOURCES' : 'NO_SOURCES')}</div>
                            <Button label={t('BACK')} isDefault={true} onClick={() => window.history.back()} />
                        </div>
            }
            {streams.length > 0 && loading ? <div className={styles.more}>{t('LOADING_SOURCES')}</div> : null}
            <Picker open={picking} title={t('SOURCES_SORT')} options={SORTS.map((value) => ({ value, label: sortLabel(value) }))} selected={sort} onSelect={pickSort} onClose={() => setPicking(false)} />
        </div>
    );
};

export default Sources;
