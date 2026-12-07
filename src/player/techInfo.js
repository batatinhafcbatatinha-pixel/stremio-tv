// Plain helpers for the technical panel.

export const resolutionName = (width, height) => {
    if (!(width > 0) || !(height > 0)) return null;
    // By the larger side, so cropped widescreen (1920x800) still reads 1080p.
    const name = width >= 3800 || height >= 2100 ? '4K' : width >= 2500 || height >= 1400 ? '1440p' : width >= 1800 || height >= 1000 ? '1080p' : width >= 1200 || height >= 700 ? '720p' : `${height}p`;
    return `${width} × ${height} (${name})`;
};

export const bytes = (value) => {
    if (!(value >= 0)) return null;
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = value;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit += 1;
    }
    return `${size >= 100 || unit === 0 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
};

export const speed = (bytesPerSecond) => (bytesPerSecond >= 0 ? `${bytes(bytesPerSecond)}/s` : null);

// Seconds buffered ahead of `time` (seconds) in a TimeRanges-like object.
export const bufferedAhead = (ranges, time) => {
    if (!ranges || !(time >= 0)) return null;
    for (let index = 0; index < ranges.length; index += 1) {
        if (ranges.start(index) <= time + 0.5 && ranges.end(index) >= time) return Math.max(0, ranges.end(index) - time);
    }
    return 0;
};

export const container = (filename) => {
    const match = /\.([a-z0-9]{2,4})$/i.exec(typeof filename === 'string' ? filename : '');
    return match ? match[1].toUpperCase() : null;
};

const CODECS = [
    [/AVC|H\.?264/i, 'H.264 (AVC)'],
    [/HEVC|H\.?265/i, 'H.265 (HEVC)'],
    [/AV1/i, 'AV1'],
    [/VP9/i, 'VP9'],
    [/EAC3|E-AC-3/i, 'Dolby Digital Plus (E-AC-3)'],
    [/AC3|AC-3/i, 'Dolby Digital (AC-3)'],
    [/TRUEHD/i, 'Dolby TrueHD'],
    [/DTS/i, 'DTS'],
    [/AAC/i, 'AAC'],
    [/OPUS/i, 'Opus'],
    [/FLAC/i, 'FLAC'],
    [/MP3|MPEG\/L3/i, 'MP3'],
];

export const codecName = (codec) => {
    if (typeof codec !== 'string' || codec.length === 0) return null;
    const known = CODECS.find(([pattern]) => pattern.test(codec));
    return known ? known[1] : codec;
};
