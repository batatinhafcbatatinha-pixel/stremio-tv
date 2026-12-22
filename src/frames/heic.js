// A HEVC keyframe as a HEIC picture, for libheif: the TV's own decoder only
// gives HEVC to its player.
const u32 = (value) => [value >>> 24 & 255, value >>> 16 & 255, value >>> 8 & 255, value & 255];
const u16 = (value) => [value >> 8 & 255, value & 255];
const text = (value) => Array.from(value, (char) => char.charCodeAt(0));

const join = (parts) => {
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    parts.forEach((part) => {
        out.set(part, at);
        at += part.length;
    });
    return out;
};
const box = (type, ...parts) => {
    const body = join(parts);
    return join([u32(body.length + 8), text(type), body]);
};

// config: the hvcC record of the track; frame: the length-prefixed keyframe.
const toHeic = (config, width, height, frame) => {
    const ftyp = box('ftyp', text('heic'), u32(0), text('mif1heicheix'));
    const meta = (offset) => box('meta', u32(0),
        box('hdlr', u32(0), u32(0), text('pict'), u32(0), u32(0), u32(0), [0]),
        box('pitm', u32(0), u16(1)),
        box('iloc', u32(0), [0x44, 0], u16(1), u16(1), u16(0), u16(1), u32(offset), u32(frame.length)),
        box('iinf', u32(0), u16(1), box('infe', [2, 0, 0, 0], u16(1), u16(0), text('hvc1'), [0])),
        box('iprp',
            box('ipco', box('hvcC', config), box('ispe', u32(0), u32(width), u32(height))),
            box('ipma', u32(0), u32(1), u16(1), [2, 0x81, 2])));
    return join([ftyp, meta(ftyp.length + meta(0).length + 8), box('mdat', frame)]);
};

// HDR (PQ, up to 10000 nits) shown as if on a common screen, which would
// give a picture too dark to tell the scene: 203 nits is paper white.
const HDR = Uint8ClampedArray.from({ length: 256 }, (_, code) => {
    const root = Math.pow(code / 255, 1 / 78.84375);
    const nits = 10000 * Math.pow(Math.max(0, root - 0.8359375) / (18.8515625 - 18.6875 * root), 1 / 0.1593017578125);
    const light = nits / 203;
    return 255 * Math.pow(Math.min(1, 1.4 * light / (1 + light)), 1 / 2.2);
});

// Planes (8 bits, or 10 in two bytes) to a small RGBA picture.
const toRgba = ({ y, cb, cr }, width, height, hdr = false) => {
    const wide = y.stride >= y.width * 2;
    const at = (plane, column, row) => {
        const index = row * plane.stride + (wide ? column * 2 : column);
        return wide ? (plane.data[index] | plane.data[index + 1] << 8) / 4 : plane.data[index];
    };
    const out = new Uint8ClampedArray(width * height * 4);
    for (let row = 0; row < height; row++) {
        const sy = Math.floor(row * y.height / height);
        const cy = Math.min(cb.height - 1, sy >> 1);
        for (let column = 0; column < width; column++) {
            const sx = Math.floor(column * y.width / width);
            const cx = Math.min(cb.width - 1, sx >> 1);
            const light = (at(y, sx, sy) - 16) * 1.164;
            const u = at(cb, cx, cy) - 128;
            const v = at(cr, cx, cy) - 128;
            const i = (row * width + column) * 4;
            out[i] = light + 1.793 * v;
            out[i + 1] = light - 0.213 * u - 0.533 * v;
            out[i + 2] = light + 2.112 * u;
            out[i + 3] = 255;
            if (hdr) for (let k = i; k < i + 3; k++) out[k] = HDR[out[k]];
        }
    }
    return out;
};

module.exports = { toHeic, toRgba };
