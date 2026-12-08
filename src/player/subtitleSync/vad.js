// Copyright (C) 2017-2026 Smart code 203358507

// Energy based voice activity detection, good enough to align subtitles:
// band-limited (≈150 Hz – 4 kHz) energy per bin, adaptive threshold between
// the noise floor and the loud parts, then gaps and blips are smoothed out.

const percentile = (values, p) => {
    const sorted = Array.from(values).sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];
};

const detectSpeech = (samples, sampleRate, { binMs = 20, minGapMs = 300, minSpeechMs = 100 } = {}) => {
    const binSize = Math.max(1, Math.round(sampleRate * binMs / 1000));
    const bins = Math.floor(samples.length / binSize);
    const energy = new Float32Array(bins);

    // One-pole high-pass (~150 Hz) followed by one-pole low-pass (~4 kHz).
    const hpAlpha = 1 / (1 + 2 * Math.PI * 150 / sampleRate);
    const lpAlpha = 1 - Math.exp(-2 * Math.PI * 4000 / sampleRate);
    let hpPrevIn = 0;
    let hpPrevOut = 0;
    let lp = 0;
    for (let bin = 0; bin < bins; bin++) {
        let sum = 0;
        const offset = bin * binSize;
        for (let i = 0; i < binSize; i++) {
            const x = samples[offset + i];
            const hp = hpAlpha * (hpPrevOut + x - hpPrevIn);
            hpPrevIn = x;
            hpPrevOut = hp;
            lp += lpAlpha * (hp - lp);
            sum += lp * lp;
        }
        energy[bin] = 10 * Math.log10(sum / binSize + 1e-10);
    }

    const speech = new Uint8Array(bins);
    if (bins === 0) {
        return speech;
    }
    const floor = percentile(energy, 0.15);
    const peak = percentile(energy, 0.95);
    const threshold = Math.max(floor + 6, floor + 0.4 * (peak - floor));
    for (let i = 0; i < bins; i++) {
        speech[i] = energy[i] > threshold ? 1 : 0;
    }

    // Close short gaps (pauses inside a sentence).
    const minGap = Math.round(minGapMs / binMs);
    let lastSpeech = -1;
    for (let i = 0; i < bins; i++) {
        if (speech[i]) {
            if (lastSpeech >= 0 && i - lastSpeech - 1 > 0 && i - lastSpeech - 1 <= minGap) {
                speech.fill(1, lastSpeech + 1, i);
            }
            lastSpeech = i;
        }
    }

    // Drop blips (clicks, short noises).
    const minSpeech = Math.round(minSpeechMs / binMs);
    let runStart = -1;
    for (let i = 0; i <= bins; i++) {
        if (i < bins && speech[i]) {
            if (runStart === -1) runStart = i;
        } else if (runStart !== -1) {
            if (i - runStart < minSpeech) speech.fill(0, runStart, i);
            runStart = -1;
        }
    }

    return speech;
};

module.exports = { detectSpeech };
