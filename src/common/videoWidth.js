const key = 'player.maxVideoWidth';
const widths = ['3840', '1920', '1280'];

function readVideoWidth() {
    try {
        const value = localStorage.getItem(key);
        if (value === 'auto' || widths.includes(value)) return value;
    } catch (error) { /* Storage may be disabled. */ }
    return 'original';
}

function saveVideoWidth(value) {
    try {
        localStorage.setItem(key, value);
    } catch (error) { /* Storage may be disabled. */ }
}

function playbackWidth() {
    const value = readVideoWidth();
    return value === 'auto' ? value : widths.includes(value) ? Number(value) : null;
}

function widthOptions(t) {
    return [
        { value: 'original', label: t('WIDTH_ORIGINAL') },
        { value: 'auto', label: t('WIDTH_AUTO') },
        { value: '3840', label: '4K' },
        { value: '1920', label: '1080p' },
        { value: '1280', label: '720p' },
    ];
}

function readPreparation() {
    try { return localStorage.getItem('player.prepareBeforePlay') === '1'; } catch (_) { return false; }
}
function savePreparation(enabled) {
    try { localStorage.setItem('player.prepareBeforePlay', enabled ? '1' : '0'); } catch (_) { /* unavailable */ }
}
// Experiment for the Samsung (AVPlay setBufferingParam), set by hand from the
// Web Inspector: localStorage['player.bufferSeconds'] = '4'. Unset: AVPlay's own.
function readBufferSeconds() {
    try {
        const value = Number(localStorage.getItem('player.bufferSeconds'));
        return Number.isInteger(value) && value >= 1 && value <= 30 ? value : null;
    } catch (_) {
        return null;
    }
}
module.exports = { readVideoWidth, saveVideoWidth, playbackWidth, widthOptions, readPreparation, savePreparation, readBufferSeconds };
