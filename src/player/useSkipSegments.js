// Skip segments of the playing episode (the web fork's hook): marks made on
// this TV, then the companion service, which detects the intro by audio
// fingerprint when no one knows it yet (polled while it works), else
// TheIntroDB (asked once the duration is known: it fits its times to this
// release) and IntroDB, and when neither knows the intro, the TV's own ear
// (src/intro).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseEpisodeId, mergeSegments, localMarks, saveLocalMark, fromSkipDb, fromIntroDb, skipDbUrl } from './skipSegments';
import { companionServiceUrl } from '../common/companion';
import { streamMediaUrl } from '../common/streamMediaUrl';
import { isTvServer } from '../common/serverAddress';
import { ownUrl, readTvMedia } from '../common/tvMedia';
import { tvHearsSpeech } from './subtitleSync/tvSpeech';
import { INTRO_WITHIN, listenForIntro } from '../intro/listen';

const POLL_MS = 15000;
const MAX_POLLS = 40;
const COMPANION_WAIT = 3000;

const fetchJson = (url, options) => fetch(url, options).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
});

const useSkipSegments = ({ episodeId, duration, time, stream, serverUrl }) => {
    const episode = useMemo(() => parseEpisodeId(episodeId), [episodeId]);
    const companionUrl = useMemo(() => companionServiceUrl(serverUrl), [serverUrl]);
    const mediaUrl = useMemo(() => streamMediaUrl(stream, serverUrl), [stream && stream.url, stream && stream.infoHash, serverUrl]);
    const [remote, setRemote] = useState([]);
    const [asked, setAsked] = useState(false);
    const [heard, setHeard] = useState([]);
    const [marks, setMarks] = useState([]);
    const onTv = isTvServer(serverUrl);
    const timeRef = useRef(time);
    timeRef.current = time;
    const ear = useRef(null);
    const [detection, setDetection] = useState('none');
    const [companionAvailable, setCompanionAvailable] = useState(false);
    const durationKnown = typeof duration === 'number' && duration > 0;

    useEffect(() => setMarks(episode ? localMarks(episodeId) : []), [episodeId]);

    useEffect(() => {
        setRemote([]);
        setAsked(false);
        setDetection('none');
        setCompanionAvailable(false);
        if (!episode || !durationKnown) return undefined;
        let cancelled = false;
        let timer = null;
        let polls = 0;
        let detectRequested = false;
        const schedule = () => {
            if (cancelled || polls++ >= MAX_POLLS) return;
            timer = setTimeout(() => fromCompanion().catch(() => null), POLL_MS);
        };
        const fromCompanion = () => fetchJson(`${companionUrl}/segments/${episodeId}?duration=${Math.round(duration)}`).then((data) => {
            if (cancelled) return null;
            setCompanionAvailable(true);
            const segments = Array.isArray(data.segments) ? data.segments : [];
            setRemote(segments);
            setDetection(data.detection);
            const hasIntro = segments.some((segment) => segment.type === 'intro');
            const busy = data.detection === 'queued' || data.detection === 'running';
            if (!hasIntro && !busy && !detectRequested && mediaUrl !== null) {
                detectRequested = true;
                return fetchJson(`${companionUrl}/segments/${episodeId}/detect`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: mediaUrl, duration: Math.round(duration) }),
                }).catch(() => null).then(() => {
                    setDetection('queued');
                    schedule();
                });
            }
            if (busy) schedule();
            return null;
        });
        const introDbUrl = `${String(serverUrl).replace(/\/+$/, '')}/introdb/${episode.imdb}/${episode.season}/${episode.episode}`;
        const fromDatabases = () => Promise.all([
            fetchJson(skipDbUrl(episode, duration)).then(fromSkipDb).catch(() => []),
            onTv ? fetchJson(introDbUrl).then(fromIntroDb).catch(() => []) : [],
        ]).then((lists) => {
            if (cancelled) return;
            setRemote(mergeSegments(...lists));
            setAsked(true);
        });
        // A PC that is off does not even refuse: it is given a few seconds.
        const answered = companionUrl === null ? Promise.reject(new Error('no companion')) : Promise.race([
            fromCompanion(),
            new Promise((resolve, reject) => setTimeout(() => reject(new Error('companion')), COMPANION_WAIT)),
        ]);
        answered.catch(fromDatabases);
        return () => {
            cancelled = true;
            if (timer !== null) clearTimeout(timer);
        };
    }, [episodeId, durationKnown, companionUrl, mediaUrl]);

    // The TV listens when nobody knows the intro and it may still come.
    const wanted = onTv && asked && mediaUrl !== null && tvHearsSpeech() && readTvMedia('intro') &&
        !remote.some((segment) => segment.type === 'intro') && !(timeRef.current > INTRO_WITHIN);
    useEffect(() => {
        setHeard([]);
        if (!wanted) return undefined;
        const listener = listenForIntro({
            episode,
            durationMs: duration,
            mediaUrl: ownUrl(mediaUrl),
            positionMs: timeRef.current || 0,
            onIntro: ({ start, end }) => setHeard([{ type: 'intro', start, end, source: 'fingerprint' }]),
        });
        ear.current = listener;
        return () => {
            ear.current = null;
            listener.stop();
        };
    }, [wanted, episodeId, mediaUrl]);
    useEffect(() => {
        if (ear.current && typeof time === 'number') ear.current.at(time);
    }, [time]);

    const mark = useCallback((type, start, end) => {
        if (!episode) return;
        saveLocalMark(episodeId, type, start, end);
        if (type === 'intro' && start !== null && end !== null && ear.current) ear.current.mark(start, end);
        setMarks(localMarks(episodeId));
        if (companionAvailable) {
            fetch(`${companionUrl}/segments/${episodeId}/mark`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, start: start === null ? null : Math.round(start), end: end === null ? null : Math.round(end) }),
            }).catch(() => null);
        }
    }, [episode, episodeId, companionAvailable, companionUrl]);

    const segments = useMemo(() => mergeSegments(marks, remote, heard), [marks, remote, heard]);
    return { available: episode !== null, segments, detection, mark };
};

export default useSkipSegments;
