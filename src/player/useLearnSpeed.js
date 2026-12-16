// While a torrent plays, how fast the streaming server's machine downloads:
// the "best combination" sort of the sources uses it.
import { useEffect } from 'react';
import { recordDownloadSpeed } from '../common/sourceIntelligence/networkSpeed';

const INTERVAL_MS = 10000;

// kind: the serverProfile kind of the server at serverUrl; each kind learns its own speed.
const useLearnSpeed = (stream, serverUrl, kind = 'pc') => {
    const torrent = stream && typeof stream.infoHash === 'string' ? `${stream.infoHash.toLowerCase()}/${typeof stream.fileIdx === 'number' ? stream.fileIdx : -1}` : null;
    useEffect(() => {
        if (!torrent || !serverUrl) return undefined;
        let cancelled = false;
        const load = () => fetch(`${serverUrl.replace(/\/+$/, '')}/${torrent}/stats.json`)
            .then((response) => (response.ok ? response.json() : null))
            .then((stats) => !cancelled && stats && recordDownloadSpeed(stats.downloadSpeed, kind))
            .catch(() => null);
        const timer = setInterval(load, INTERVAL_MS);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [torrent, serverUrl, kind]);
};

export default useLearnSpeed;
