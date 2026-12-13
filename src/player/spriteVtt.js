// WebVTT thumbnail index: cues whose text is `sheet.jpg#xywh=x,y,w,h`.

const toSeconds = (stamp) => {
    const parts = stamp.trim().split(':').map(Number);
    if (parts.some((part) => !Number.isFinite(part))) return NaN;
    return parts.reduce((total, part) => total * 60 + part, 0);
};

const parseSpriteVtt = (text) => {
    const cues = [];
    const lines = String(text || '').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const timing = lines[i].match(/^\s*([\d:.]+)\s*-->\s*([\d:.]+)/);
        if (!timing) continue;
        const target = (lines[i + 1] || '').match(/^\s*([^#\s]+)#xywh=(\d+),(\d+),(\d+),(\d+)\s*$/);
        if (!target) continue;
        const start = toSeconds(timing[1]);
        const end = toSeconds(timing[2]);
        if (!(end > start)) continue;
        cues.push({ start, end, sheet: target[1], x: Number(target[2]), y: Number(target[3]), w: Number(target[4]), h: Number(target[5]) });
    }
    return cues.sort((a, b) => a.start - b.start);
};

// Cue showing time t (binary search), or null.
const cueAt = (cues, t) => {
    let low = 0;
    let high = cues.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        if (t < cues[middle].start) high = middle - 1;
        else if (t >= cues[middle].end) low = middle + 1;
        else return cues[middle];
    }
    return null;
};

export { parseSpriteVtt, cueAt };
