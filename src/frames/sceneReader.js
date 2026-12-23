// Scenes of the film read by the TV itself: the keyframe at or before a
// moment (mkv.js), decoded here. H.264 and the rest by WebCodecs in
// software: with the hardware decoder, a few scenes in a row froze the film
// on the Samsung. HEVC by libheif (heic.js), XviD and
// MPEG-2 here (xvid.js, divx3.js, mpeg2.js).
import { ALL_FORMATS, EncodedPacketSink, Input, UrlSource } from 'mediabunny';
import heifUrl from 'libheif-js/libheif-wasm/libheif-bundle.js';
import { fromStream, toHeic, toRgba } from './heic';
import { readKeyframe, readKeyframeIndex } from './mkv';
import { readAviIndex, readAviKeyframe } from './avi';
import { decodeDivx3 } from './divx3';
import { readMpegIndex, readMpegKeyframe } from './mpegStream';
import { decodePicture } from './mpeg2';
import { startCode, toRgba as pictureToRgba } from './pictures';
import { decodeKeyframe, readHeader } from './xvid';

// Loaded as the file it comes as: bundled, it takes the worker for a page.
let heif = null;
const loadHeif = () => {
    if (heif === null) {
        heif = (async () => {
            self.importScripts(heifUrl);
            const lib = await self.libheif();
            if (lib.ready) await lib.ready;
            return lib;
        })();
        heif.catch(() => { heif = null; });
    }
    return heif;
};

const fit = (width, height, limit) => {
    const scale = Math.min(1, limit / width);
    return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
};
const canvasOf = (width, height) => {
    const canvas = new OffscreenCanvas(width, height);
    return [canvas, canvas.getContext('2d')];
};

const decodeHeif = async (config, data, limit, hdr) => {
    const lib = await loadHeif();
    const film = config.description ? { description: new Uint8Array(config.description), data } : fromStream(data);
    const [image] = new lib.HeifDecoder().decode(toHeic(film.description, config.codedWidth, config.codedHeight, film.data));
    if (!image) throw new Error('no picture');
    try {
        const decoded = await lib.heif_js_decode_image2(image.handle, lib.heif_colorspace.heif_colorspace_YCbCr, lib.heif_chroma.heif_chroma_420);
        if (!decoded || decoded.code) throw new Error('hevc');
        try {
            const plane = (id) => decoded.channels.find((channel) => channel.id === id);
            const planes = {
                y: plane(lib.heif_channel.heif_channel_Y),
                cb: plane(lib.heif_channel.heif_channel_Cb),
                cr: plane(lib.heif_channel.heif_channel_Cr),
            };
            const [width, height] = fit(planes.y.width, planes.y.height, limit);
            const [canvas, context] = canvasOf(width, height);
            context.putImageData(new ImageData(toRgba(planes, width, height, hdr), width, height), 0, 0);
            return canvas;
        } finally {
            if (decoded.image) lib.heif_image_release(decoded.image);
        }
    } finally {
        image.free();
    }
};

const decodeVideo = (config, data, limit) => new Promise((resolve, reject) => {
    const decoder = new VideoDecoder({
        output: (frame) => {
            const [width, height] = fit(frame.displayWidth, frame.displayHeight, limit);
            const [canvas, context] = canvasOf(width, height);
            context.drawImage(frame, 0, 0, width, height);
            frame.close();
            resolve(canvas);
        },
        error: reject,
    });
    decoder.configure({ ...config, hardwareAcceleration: 'prefer-software' });
    decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp: 0, data }));
    decoder.flush().then(() => {
        decoder.close();
        reject(new Error('no picture'));
    }, reject);
});

const decodeOld = (config, data) => {
    const { codec, description } = config;
    if (codec === 'divx3') return decodeDivx3(data, { width: config.codedWidth, height: config.codedHeight });
    if (codec === 'mpeg4') return decodeKeyframe(data, readHeader(description));
    const whole = new Uint8Array(description.length + data.length);
    whole.set(description);
    whole.set(data, description.length);
    return decodePicture(whole);
};
const drawPicture = (picture, limit) => {
    const [full, whole] = canvasOf(picture.width, picture.height);
    whole.putImageData(new ImageData(pictureToRgba(picture), picture.width, picture.height), 0, 0);
    const [width, height] = fit(picture.width, picture.height, limit);
    const [canvas, context] = canvasOf(width, height);
    context.drawImage(full, 0, 0, width, height);
    return canvas;
};

// One range of the film, dropped as soon as enough of it came.
const rangeOf = (url, signal) => async (start, length, enough) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort);
    try {
        const response = await fetch(url, { headers: { range: `bytes=${start}-${start + length - 1}` }, signal: controller.signal });
        if (response.status !== 206) throw new Error(`range ${response.status}`);
        const reader = response.body.getReader();
        let bytes = new Uint8Array(256 * 1024);
        let size = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (size + value.length > bytes.length) {
                const bigger = new Uint8Array(Math.max(bytes.length * 2, size + value.length));
                bigger.set(bytes.subarray(0, size));
                bytes = bigger;
            }
            bytes.set(value, size);
            size += value.length;
            if (enough && enough(bytes.subarray(0, size))) {
                abort();
                break;
            }
        }
        return bytes.slice(0, size);
    } finally {
        signal.removeEventListener('abort', abort);
    }
};

// XviD in an MP4: the reader below finds its keyframes but not its header,
// which is with the film's index (moov), at the start or the end of the file.
const mp4Header = async (read) => {
    let at = 0;
    for (let i = 0; i < 16; i++) {
        const box = await read(at, 16);
        if (box.length < 16) break;
        const view = new DataView(box.buffer, box.byteOffset);
        const size = view.getUint32(0) === 1 ? view.getUint32(8) * 4294967296 + view.getUint32(12) : view.getUint32(0);
        if (view.getUint32(4) === 0x6d6f6f76) {
            const moov = await read(at, size);
            const found = startCode(moov, (code) => code >= 0x20 && code <= 0x2f);
            return found < 0 ? null : moov.slice(found - 4, found + 256);
        }
        if (size < 8) break;
        at += size;
    }
    return null;
};

// MP4 and the rest, or an MKV without an index.
const generalReader = async (url, read) => {
    const input = new Input({ source: new UrlSource(url, { maxCacheSize: 16 * 1024 * 1024 }), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('no video');
    const sink = new EncodedPacketSink(track);
    let config = await track.getDecoderConfig();
    if (!config && await track.getInternalCodecId() === 'mp4v') config = { codec: 'mpeg4', description: await mp4Header(read) };
    if (!config || config.description === null) throw new Error('codec');
    return {
        config,
        frame: async (time) => {
            const packet = await sink.getKeyPacket(time / 1000) || await sink.getFirstPacket();
            if (!packet) throw new Error('no scene');
            return { time: Math.round(packet.timestamp * 1000), data: packet.data };
        },
        close: () => input.dispose && input.dispose(),
    };
};

const sizeOf = async (url, signal) => {
    const response = await fetch(url, { headers: { range: 'bytes=0-0' }, signal });
    const size = Number((response.headers.get('content-range') || '').split('/')[1]);
    if (response.body) response.body.cancel().catch(() => undefined);
    return size > 0 ? size : 0;
};

export const createSceneReader = (url) => {
    const controller = new AbortController();
    const read = rangeOf(url, controller.signal);
    const opened = (async () => {
        const mkv = await readKeyframeIndex(read);
        if (mkv) return { config: mkv.config, hdr: mkv.hdr, frame: (time) => readKeyframe(read, mkv, time) };
        const avi = await readAviIndex(read);
        if (avi) return { config: avi.config, frame: (time) => readAviKeyframe(read, avi, time) };
        const mpeg = await readMpegIndex(read, await sizeOf(url, controller.signal));
        if (mpeg) return { config: { codec: 'mpeg2', description: mpeg.description }, frame: (time) => readMpegKeyframe(read, mpeg, time) };
        return generalReader(url, read);
    })();
    opened.catch(() => undefined);
    return {
        ready: opened,
        // { canvas, time (ms) } of the scene, at most `limit` pixels wide.
        at: async (seconds, limit) => {
            const { config, hdr, frame } = await opened;
            const { time, data } = await frame(seconds * 1000);
            if (/^(mpeg|divx)/.test(config.codec)) return { canvas: drawPicture(decodeOld(config, data), limit), time };
            const hevc = /^(hvc1|hev1|dvh1|dvhe)/.test(config.codec);
            return { canvas: await (hevc ? decodeHeif : decodeVideo)(config, data, limit, hdr), time };
        },
        close: () => {
            controller.abort();
            opened.then((film) => film.close && film.close(), () => undefined);
        },
    };
};
