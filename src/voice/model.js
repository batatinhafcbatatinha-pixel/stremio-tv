// Silero VAD v6 (MIT, Silero Team) without an ONNX runtime. Two thirds of the
// model's time there went on its first layer, a fixed 256-point DFT: here it
// is an FFT, and the rest (four small convolutions and an LSTM of 128) one
// small SIMD loop. 30 s of sound take 2.1 s on the Samsung, 9 s before, with
// the same decisions (scripts/voice-model.py makes the weights).
const WINDOW = 512;
const CONTEXT = 64;
const BINS = 129;
const HIDDEN = 128;
// Order of the weights in the file (float16).
const SHAPES = { w0: 128 * 387, b0: 128, w1: 64 * 384, b1: 64, w2: 64 * 192, b2: 64, w3: 128 * 192, b3: 128, lw: 512 * 128, lr: 512 * 128, lb: 512, ow: 128, ob: 1 };

// (w, x, out, bias, rows, n): out[r] = bias[r] + sum(w[r][i] * x[i]), four
// at a time (WebAssembly SIMD, 412 bytes); n is a multiple of 4. Written by
// hand: 3.5 times the speed of the same loop in JavaScript on the Samsung.
const KERNEL = 'AGFzbQEAAAABCgFgBn9/f39/fwACCAEBZQFtAgABAwIBAAcFAQFmAAAK8AIB7QICAn8EewJAA0AgBEUNASABIQYgBSEH/QwAAAAAAAAAAAAAAAAAAAAAIQj9DAAAAAAAAAAAAAAAAAAAAAAhCf0MAAAAAAAAAAAAAAAAAAAAACEK/QwAAAAAAAAAAAAAAAAAAAAAIQsCQANAIAdBEEgNASAA/QACACAG/QACAP3mASAI/eQBIQggAP0AAhAgBv0AAhD95gEgCf3kASEJIAD9AAIgIAb9AAIg/eYBIAr95AEhCiAA/QACMCAG/QACMP3mASAL/eQBIQsgAEHAAGohACAGQcAAaiEGIAdBEGshBwwACwsCQANAIAdBBEgNASAA/QACACAG/QACAP3mASAI/eQBIQggAEEQaiEAIAZBEGohBiAHQQRrIQcMAAsLIAggCf3kASAKIAv95AH95AEhCCACIAj9HwAgCP0fAZIgCP0fApIgCP0fA5IgAyoCAJI4AgAgAkEEaiECIANBBGohAyAEQQFrIQQMAAsLCw==';

const fromHalf = (value) => {
    const exponent = (value >> 10) & 31;
    const fraction = value & 1023;
    const size = exponent === 0 ? fraction * Math.pow(2, -24) : (1 + fraction / 1024) * Math.pow(2, exponent - 15);
    return value & 32768 ? -size : size;
};

const createVoiceModel = (buffer) => {
    const half = new Uint16Array(buffer);
    // Everything lives in one memory, so the kernel reaches it; rows of
    // weights are padded to a multiple of 4.
    const memory = new WebAssembly.Memory({ initial: 24 });
    let top = 0;
    const room = (size) => {
        const array = new Float32Array(memory.buffer, top, size);
        top += Math.ceil(size / 4) * 16;
        return array;
    };
    const ROWS = { w0: 387 };
    const m = {};
    let offset = 0;
    Object.keys(SHAPES).forEach((name) => {
        const row = ROWS[name] || SHAPES[name];
        const padded = Math.ceil(row / 4) * 4;
        m[name] = room(ROWS[name] ? SHAPES[name] / row * padded : SHAPES[name]);
        for (let i = 0; i < SHAPES[name]; i++) m[name][Math.floor(i / row) * padded + i % row] = fromHalf(half[offset + i]);
        offset += SHAPES[name];
    });
    if (offset !== half.length) throw new Error('voice model: wrong size');
    const N = 256;
    const hann = new Float32Array(N);
    const cos = new Float32Array(N / 2);
    const sin = new Float32Array(N / 2);
    const reversed = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
        let r = 0;
        for (let b = 0; b < 8; b++) if (i & (1 << b)) r |= 128 >> b;
        reversed[i] = r;
    }
    for (let i = 0; i < N / 2; i++) {
        cos[i] = Math.cos(2 * Math.PI * i / N);
        sin[i] = -Math.sin(2 * Math.PI * i / N);
    }
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    const fft = () => {
        for (let size = 2; size <= N; size *= 2) {
            const step = N / size;
            const halfSize = size / 2;
            for (let start = 0; start < N; start += size) {
                for (let k = 0; k < halfSize; k++) {
                    const a = start + k;
                    const b = a + halfSize;
                    const c = cos[k * step];
                    const s = sin[k * step];
                    const x = re[b] * c - im[b] * s;
                    const y = re[b] * s + im[b] * c;
                    re[b] = re[a] - x;
                    im[b] = im[a] - y;
                    re[a] += x;
                    im[a] += y;
                }
            }
        }
    };
    const frame = new Float32Array(CONTEXT + WINDOW + CONTEXT);
    // Two real frames per FFT, as its real and imaginary parts. Magnitudes go
    // in time-first rows with an empty one each side (the padding).
    const spectrum = room(6 * BINS + 4);
    const pair = (first) => {
        for (let i = 0; i < N; i++) {
            const r = reversed[i];
            re[r] = frame[first * 128 + i] * hann[i];
            im[r] = frame[first * 128 + 128 + i] * hann[i];
        }
        fft();
        const one = (first + 1) * BINS;
        const two = one + BINS;
        for (let k = 0; k < BINS; k++) {
            const j = (N - k) & 255;
            const ar = (re[k] + re[j]) * 0.5;
            const ai = (im[k] - im[j]) * 0.5;
            const br = (im[k] + im[j]) * 0.5;
            const bi = (re[j] - re[k]) * 0.5;
            spectrum[one + k] = Math.sqrt(ar * ar + ai * ai);
            spectrum[two + k] = Math.sqrt(br * br + bi * bi);
        }
    };
    const plain = (w, x, out, bias, rows, n) => {
        const f = new Float32Array(memory.buffer);
        for (let r = 0; r < rows; r++) {
            let sum = f[(bias >> 2) + r];
            for (let i = 0; i < n; i++) sum += f[(w >> 2) + r * n + i] * f[(x >> 2) + i];
            f[(out >> 2) + r] = sum;
        }
    };
    let multiply = plain;
    try {
        const code = Uint8Array.from(atob(KERNEL), (char) => char.charCodeAt(0));
        multiply = new WebAssembly.Instance(new WebAssembly.Module(code), { e: { m: memory } }).exports.f;
    } catch (error) {
        // No SIMD in this browser: the same loop in JavaScript.
    }
    // Convolution of 3 over time-first rows (row 0 and the last are padding);
    // the weights are stored time-first too: one dot product each.
    const conv = (input, channels, weights, bias, outputs, stride, steps, output) => {
        const width = Math.ceil(channels * 3 / 4) * 4;
        for (let t = 0; t < steps; t++) {
            const row = (t + 1) * outputs;
            multiply(weights.byteOffset, input.byteOffset + t * stride * channels * 4, output.byteOffset + row * 4, bias.byteOffset, outputs, width);
            for (let o = row; o < row + outputs; o++) if (!(output[o] > 0)) output[o] = 0;
        }
    };
    const c0 = room(6 * 128);
    const c1 = room(4 * 64);
    const c2 = room(3 * 64);
    const c3 = room(3 * 128);
    const inputGates = room(512);
    const gates = room(512);
    const h = room(HIDDEN);
    const c = new Float32Array(HIDDEN);
    const sigmoid = (x) => 1 / (1 + Math.exp(-x));

    // Chance of voice (0-1) in each 32 ms of 16 kHz mono samples, which may still
    // be arriving: `advance(ready)` hears the first `ready` ones and returns all
    // the chances known. One recording at a time.
    const listen = (samples) => {
        h.fill(0);
        c.fill(0);
        const count = Math.ceil(samples.length / WINDOW);
        const chances = new Float32Array(count);
        let w = 0;
        return (ready) => {
            for (; w < count && (ready >= samples.length || (w + 1) * WINDOW <= ready); w++) {
                const start = w * WINDOW - CONTEXT;
                for (let i = 0; i < CONTEXT + WINDOW; i++) frame[i] = start + i >= 0 && start + i < samples.length ? samples[start + i] : 0;
                for (let i = 0; i < CONTEXT; i++) frame[CONTEXT + WINDOW + i] = frame[CONTEXT + WINDOW - 2 - i];
                pair(0);
                pair(2);
                conv(spectrum, BINS, m.w0, m.b0, 128, 1, 4, c0);
                conv(c0, 128, m.w1, m.b1, 64, 2, 2, c1);
                conv(c1, 64, m.w2, m.b2, 64, 2, 1, c2);
                conv(c2, 64, m.w3, m.b3, 128, 1, 1, c3);
                multiply(m.lw.byteOffset, c3.byteOffset + HIDDEN * 4, inputGates.byteOffset, m.lb.byteOffset, 512, HIDDEN);
                multiply(m.lr.byteOffset, h.byteOffset, gates.byteOffset, inputGates.byteOffset, 512, HIDDEN);
                let out = m.ob[0];
                for (let i = 0; i < HIDDEN; i++) {
                    c[i] = sigmoid(gates[256 + i]) * c[i] + sigmoid(gates[i]) * Math.tanh(gates[384 + i]);
                    h[i] = sigmoid(gates[128 + i]) * Math.tanh(c[i]);
                    if (h[i] > 0) out += h[i] * m.ow[i];
                }
                chances[w] = sigmoid(out);
            }
            return chances;
        };
    };
    const detect = (samples) => listen(samples)(samples.length);
    detect.listen = listen;
    return detect;
};

module.exports = { createVoiceModel, WINDOW };
