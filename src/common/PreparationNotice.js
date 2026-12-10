const React = require('react');

function PreparationNotice({ status, t }) {
    if (!status) return null;
    const percent = status.target > 0 ? Math.min(100, Math.floor(status.downloaded / status.target * 100)) : 0;
    const diskError = ['insufficient_disk_space', 'disk_cache_required', 'disk_space_unavailable', 'file_exceeds_preparation_limit'].includes(status.error);
    return (
        <div role={'dialog'} aria-label={t('PREPARE_VIDEO')} data-nav-scope={''}
            onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}
            style={{ position: 'absolute', inset: 0, zIndex: 100, background: 'rgba(0,0,0,.94)', color: 'white', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32, textAlign: 'center' }}>
            <h2>{t('PREPARE_VIDEO')}</h2>
            <p aria-live={'polite'}>{status.error ? t(diskError ? 'PREPARE_DISK' : 'PREPARE_UNAVAILABLE') :
                status.waitSeconds != null ? t('PREPARE_WAIT') + ' ' + Math.max(1, Math.ceil(status.waitSeconds / 60)) + ' min' : t('PREPARE_MEASURING')}</p>
            {!status.error && <progress max={100} value={percent} aria-label={t('PREPARE_VIDEO')} style={{ width: 'min(80%, 420px)' }} />}
            <p>{t('PREPARE_ESTIMATE')}</p>
            <button type={'button'} data-nav={'prepare-play'} data-nav-autofocus={''} autoFocus={true}
                onClick={status.playNow} style={{ padding: '12px 24px', fontSize: 18, cursor: 'pointer' }}>{t('PREPARE_PLAY_NOW')}</button>
        </div>
    );
}
module.exports = PreparationNotice;
