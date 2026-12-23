// Scenes of the film read by the TV itself: the keyframe at or before a
// moment (mkv.js), decoded here. H.264 and the rest by WebCodecs in
// software: with the hardware decoder, a few scenes in a row froze the film
// on the Samsung. HEVC by libheif (heic.js), XviD by xvid.js.
import { ALL_FORMATS, EncodedPacketSink, Input, UrlSource } from 'mediabunny';
import heifUrl from 'libheif-js/libheif-wasm/libheif-bundle.js';
import { toHeic, toRgba } from './heic';
import { readKeyframe, readKeyframeIndex } from './mkv';
import { readAviIndex, readAviKeyframe } from './avi';
import { toRgba as xvidToRgba } from './xvid';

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
    const [image] = new lib.HeifDecoder().decode(toHeic(new Uint8Array(config.description), config.codedWidth, config.codedHeight, data));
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

const drawPicture = (picture, limit) => {
    const [full, whole] = canvasOf(picture.width, picture.height);
    whole.putImageData(new ImageData(xvidToRgba(picture), picture.width, picture.height), 0, 0);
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

// MP4 and the rest, or an MKV without an index.
const generalReader = async (url) => {
    const input = new Input({ source: new UrlSource(url, { maxCacheSize: 16 * 1024 * 1024 }), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('no video');
    const sink = new EncodedPacketSink(track);
    const config = await track.getDecoderConfig();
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

export const createSceneReader = (url) => {
    const controller = new AbortController();
    const read = rangeOf(url, controller.signal);
    const opened = (async () => {
        const mkv = await readKeyframeIndex(read);
        if (mkv) return { config: mkv.config, hdr: mkv.hdr, frame: (time) => readKeyframe(read, mkv, time) };
        const avi = await readAviIndex(read);
        if (avi) return { frame: (time) => readAviKeyframe(read, avi, time) };
        return generalReader(url);
    })();
    opened.catch(() => undefined);
    return {
        ready: opened,
        // { canvas, time (ms) } of the scene, at most `limit` pixels wide.
        at: async (seconds, limit) => {
            const { config, hdr, frame } = await opened;
            const { time, data, picture } = await frame(seconds * 1000);
            if (picture) return { canvas: drawPicture(picture, limit), time };
            const hevc = /^(hvc1|hev1|dvh1|dvhe)/.test(config.codec);
            return { canvas: await (hevc ? decodeHeif : decodeVideo)(config, data, limit, hdr), time };
        },
        close: () => {
            controller.abort();
            opened.then((film) => film.close && film.close(), () => undefined);
        },
    };
};
