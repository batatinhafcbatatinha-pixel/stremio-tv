// A model packed by scripts/pack-model.py, back to its ONNX file.
const half = new Float32Array(65536);
for (let i = 0; i < 65536; i++) {
    const exponent = (i >> 10) & 31;
    const fraction = i & 1023;
    const size = exponent === 0 ? fraction * Math.pow(2, -24) : (1 + fraction / 1024) * Math.pow(2, exponent - 15);
    half[i] = i & 32768 ? -size : size;
}

const unpackModel = (buffer) => {
    const view = new DataView(buffer);
    const headerSize = view.getUint32(0, true);
    const { size, runs } = JSON.parse(String.fromCharCode.apply(null, new Uint8Array(buffer, 4, headerSize)));
    const out = new Uint8Array(size);
    const floats = runs.reduce((sum, run) => sum + run[1], 0);
    const halves = new Uint16Array(buffer, 4 + headerSize, floats);
    const rest = new Uint8Array(buffer, 4 + headerSize + floats * 2);
    let at = 0;
    let taken = 0;
    let used = 0;
    const copy = (to) => {
        out.set(rest.subarray(used, used + to - at), at);
        used += to - at;
    };
    runs.forEach(([offset, count]) => {
        copy(offset);
        // Weights sit at any byte of the file: expand apart, then copy.
        const values = new Float32Array(count);
        for (let i = 0; i < count; i++) values[i] = half[halves[taken + i]];
        out.set(new Uint8Array(values.buffer), offset);
        taken += count;
        at = offset + count * 4;
    });
    copy(size);
    return out;
};

module.exports = { unpackModel };
