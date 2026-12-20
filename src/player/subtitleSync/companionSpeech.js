// Speech windows from the companion service (Subgen): Silero VAD on the PC
// is far more reliable than loudness on the TV, which music fools.
// Returns { windows: [{ start, speech: Uint8Array }], durationMs } or null.

const expand = ({ start, bins, runs }) => {
    const speech = new Uint8Array(bins);
    (runs || []).forEach(([from, to]) => speech.fill(1, Math.max(0, from), Math.min(bins, to)));
    return { start, speech };
};

const companionSpeech = async ({ companionUrl, mediaUrl, durationMs, positionMs = 0, signal, timeoutMs = 180000 }) => {
    if (!companionUrl || !mediaUrl || !(durationMs > 0)) return null;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const abort = () => controller && controller.abort();
    const timer = setTimeout(abort, timeoutMs);
    if (signal && signal.addEventListener) signal.addEventListener('abort', abort);
    try {
        const query = `media=${encodeURIComponent(mediaUrl)}&duration_ms=${Math.round(durationMs)}&position_ms=${Math.round(positionMs || 0)}`;
        const response = await fetch(`${companionUrl}/speech?${query}`, controller ? { signal: controller.signal } : undefined);
        if (!response.ok) return null;
        const body = await response.json();
        const windows = Array.isArray(body && body.windows) ? body.windows.filter((window) => window && window.bins > 0).map(expand) : [];
        return windows.length ? { windows, durationMs: body.durationMs || durationMs } : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
        if (signal && signal.removeEventListener) signal.removeEventListener('abort', abort);
    }
};

module.exports = { companionSpeech, expand };
