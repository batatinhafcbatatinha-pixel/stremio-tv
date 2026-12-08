// Copyright (C) 2017-2026 Smart code 203358507

// Subtitle cues: { start, end, text } with times in milliseconds.

const TIME_RE = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;

const parseTimestamp = (value) => {
    const match = TIME_RE.exec(value);
    if (match === null) {
        return null;
    }
    const [, hours = '0', minutes, seconds, fraction] = match;
    const millis = parseInt(fraction.padEnd(3, '0'), 10);
    return ((parseInt(hours, 10) * 60 + parseInt(minutes, 10)) * 60 + parseInt(seconds, 10)) * 1000 + millis;
};

const parseAssTimestamp = (value) => {
    const match = /^\s*(\d+):(\d{1,2}):(\d{1,2})[.](\d{1,3})\s*$/.exec(value);
    if (match === null) {
        return null;
    }
    const [, hours, minutes, seconds, fraction] = match;
    return ((parseInt(hours, 10) * 60 + parseInt(minutes, 10)) * 60 + parseInt(seconds, 10)) * 1000 + parseInt(fraction.padEnd(3, '0'), 10);
};

const parseAss = (text) => {
    const cues = [];
    let format = null;
    text.split(/\r?\n/).forEach((line) => {
        if (/^\s*\[events\]/i.test(line)) {
            format = null;
            return;
        }
        const formatMatch = /^\s*Format\s*:(.*)$/i.exec(line);
        if (formatMatch !== null) {
            format = formatMatch[1].split(',').map((field) => field.trim().toLowerCase());
            return;
        }
        const dialogueMatch = /^\s*Dialogue\s*:(.*)$/i.exec(line);
        if (dialogueMatch === null || format === null) {
            return;
        }
        const values = dialogueMatch[1].split(',');
        const textIndex = format.indexOf('text');
        const fields = values.slice(0, textIndex).concat(values.slice(textIndex).join(','));
        const start = parseAssTimestamp(fields[format.indexOf('start')]);
        const end = parseAssTimestamp(fields[format.indexOf('end')]);
        if (start !== null && end !== null && end > start) {
            cues.push({ start, end, text: (fields[textIndex] || '').replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').trim() });
        }
    });
    return cues;
};

const parseSrtOrVtt = (text) => {
    const cues = [];
    const blocks = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
    blocks.forEach((block) => {
        const lines = block.split('\n');
        const timingIndex = lines.findIndex((line) => line.includes('-->'));
        if (timingIndex === -1) {
            return;
        }
        const [rawStart, rawEnd] = lines[timingIndex].split('-->');
        const start = parseTimestamp(rawStart);
        const end = parseTimestamp(rawEnd);
        if (start === null || end === null || end <= start) {
            return;
        }
        cues.push({ start, end, text: lines.slice(timingIndex + 1).join('\n').trim() });
    });
    return cues;
};

const parseSubtitles = (text) => {
    if (typeof text !== 'string' || text.length === 0) {
        return [];
    }
    const cues = /^\s*\[script info\]/im.test(text) || /^\s*Dialogue\s*:/im.test(text) ?
        parseAss(text)
        :
        parseSrtOrVtt(text);
    return cues.sort((a, b) => a.start - b.start);
};

const formatVttTimestamp = (time) => {
    const value = Math.max(0, Math.round(time));
    const pad = (number, size) => String(number).padStart(size, '0');
    const hours = Math.floor(value / 3600000);
    const minutes = Math.floor(value / 60000) % 60;
    const seconds = Math.floor(value / 1000) % 60;
    return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(value % 1000, 3)}`;
};

const toVtt = (cues) => {
    const body = cues
        .filter((cue) => cue.end > 0)
        .map((cue, index) => `${index + 1}\n${formatVttTimestamp(cue.start)} --> ${formatVttTimestamp(cue.end)}\n${cue.text}`)
        .join('\n\n');
    return `WEBVTT\n\n${body}\n`;
};

module.exports = {
    parseSubtitles,
    toVtt,
};
