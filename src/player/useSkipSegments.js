// Skip segments of the playing episode (the web fork's hook): marks made on
// this TV, then the companion service, which detects the intro by audio
// fingerprint when no one knows it yet (polled while it works), else
// TheIntroDB (asked once the duration is known: it fits its times to this
// release).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { parseEpisodeId, mergeSegments, localMarks, saveLocalMark, fromSkipDb, skipDbUrl } from './skipSegments';
import { companionServiceUrl } from '../common/companion';
import { streamMediaUrl } from '../common/streamMediaUrl';

const POLL_MS = 15000;
const MAX_POLLS = 40;

const fetchJson = (url, options) => fetch(url, options).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
});

const useSkipSegments = ({ episodeId, duration, stream, serverUrl }) => {
    const episode = useMemo(() => parseEpisodeId(episodeId), [episodeId]);
    const companionUrl = useMemo(() => companionServiceUrl(serverUrl), [serverUrl]);
    const mediaUrl = useMemo(() => streamMediaUrl(stream, serverUrl), [stream && stream.url, stream && stream.infoHash, serverUrl]);
    const [remote, setRemote] = useState([]);
    const [marks, setMarks] = useState([]);
    const [detection, setDetection] = useState('none');
    const [companionAvailable, setCompanionAvailable] = useState(false);
    const durationKnown = typeof duration === 'number' && duration > 0;

    useEffect(() => setMarks(episode ? localMarks(episodeId) : []), [episodeId]);

    useEffect(() => {
        setRemote([]);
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
        const fromSkipDbService = () => fetchJson(skipDbUrl(episode, duration))
            .then((data) => {
                if (!cancelled) setRemote(fromSkipDb(data));
            })
            .catch(() => null);
        if (companionUrl !== null) fromCompanion().catch(fromSkipDbService);
        else fromSkipDbService();
        return () => {
            cancelled = true;
            if (timer !== null) clearTimeout(timer);
        };
    }, [episodeId, durationKnown, companionUrl, mediaUrl]);

    const mark = useCallback((type, start, end) => {
        if (!episode) return;
        saveLocalMark(episodeId, type, start, end);
        setMarks(localMarks(episodeId));
        if (companionAvailable) {
            fetch(`${companionUrl}/segments/${episodeId}/mark`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, start: start === null ? null : Math.round(start), end: end === null ? null : Math.round(end) }),
            }).catch(() => null);
        }
    }, [episode, episodeId, companionAvailable, companionUrl]);

    const segments = useMemo(() => mergeSegments(marks, remote), [marks, remote]);
    return { available: episode !== null, segments, detection, mark };
};

export default useSkipSegments;
