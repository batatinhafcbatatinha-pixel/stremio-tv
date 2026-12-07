// Skip segments of the playing episode: marks made on this TV, then
// TheIntroDB (asked once the duration is known: it fits its times to the
// length of this release).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { parseEpisodeId, mergeSegments, localMarks, saveLocalMark, fromSkipDb, skipDbUrl } from './skipSegments';

const useSkipSegments = (episodeId, duration) => {
    const episode = useMemo(() => parseEpisodeId(episodeId), [episodeId]);
    const [remote, setRemote] = useState([]);
    const [marks, setMarks] = useState([]);
    const durationKnown = typeof duration === 'number' && duration > 0;

    useEffect(() => setMarks(episode ? localMarks(episodeId) : []), [episodeId]);

    useEffect(() => {
        setRemote([]);
        if (!episode || !durationKnown) return undefined;
        let cancelled = false;
        fetch(skipDbUrl(episode, duration))
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (!cancelled && data) setRemote(fromSkipDb(data));
            })
            .catch(() => null);
        return () => {
            cancelled = true;
        };
    }, [episodeId, durationKnown]);

    const mark = useCallback((type, start, end) => {
        if (!episode) return;
        saveLocalMark(episodeId, type, start, end);
        setMarks(localMarks(episodeId));
    }, [episode, episodeId]);

    const segments = useMemo(() => mergeSegments(marks, remote), [marks, remote]);
    return { available: episode !== null, segments, mark };
};

export default useSkipSegments;
