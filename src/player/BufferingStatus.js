// What is going on while a video loads, in words under the spinner: a
// torrent says its peers and speed (from the streaming server), or that
// nobody shares it. As in the web fork's Buffering.
import React, { useEffect, useState } from 'react';
import { useTorrentStats } from './TechPanel';
import { t } from '../common/i18n';
import styles from './Player.less';

// After this long without anyone sharing a torrent, say so.
const NO_PEERS_MS = 15000;

const BufferingStatus = ({ stream, serverUrl }) => {
    const torrent = stream && typeof stream.infoHash === 'string';
    const stats = useTorrentStats(true, stream, serverUrl);
    const [startedAt] = useState(() => Date.now());
    const [, setTick] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
        return () => clearInterval(timer);
    }, []);
    if (!torrent) return null;
    const peers = stats && typeof stats.peers === 'number' ? stats.peers : 0;
    const speed = stats && typeof stats.downloadSpeed === 'number' ? stats.downloadSpeed / (1024 * 1024) : 0;
    const status = peers > 0 ? t('BUFFERING_PEERS', { peers, speed: speed.toFixed(1).replace('.', t('DECIMAL')) })
        : Date.now() - startedAt > NO_PEERS_MS ? t('BUFFERING_NO_PEERS')
        : t('BUFFERING_CONNECTING');
    return <div className={styles.bufferingStatus}>{status}</div>;
};

export default BufferingStatus;
