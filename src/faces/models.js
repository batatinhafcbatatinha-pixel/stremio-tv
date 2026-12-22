// The two face models, as OpenCV runs them on the PC (stremio-subgen): YuNet
// finds the faces (MIT) and SFace turns one into 128 numbers, close
// for the same person (Apache 2.0).
import * as ort from 'onnxruntime-web/wasm';
import glueUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm';
import readFile from '../common/readFile';
import { unpackModel } from './unpack';
import yunetUrl from './yunet.onnx';
import sfaceUrl from './sface.pack';

const SIDE = 640;
const FACE = 112;
const MIN_SCORE = 0.8;
const OVERLAP = 0.3;
// Where SFace expects the eyes, the nose and the mouth corners.
const LANDMARKS = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];

const canvasOf = (width, height) => {
    const canvas = new OffscreenCanvas(width, height);
    return canvas.getContext('2d', { willReadFrequently: true });
};

const planes = (context, side, order) => {
    const { data } = context.getImageData(0, 0, side, side);
    const count = side * side;
    const out = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) out[k * count + i] = data[i * 4 + order[k]];
    return new ort.Tensor('float32', out, [1, 3, side, side]);
};

const overlap = (a, b) => {
    const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return width * height / (a.w * a.h + b.w * b.h - width * height);
};

let sessions = null;
export const loadModels = () => {
    if (sessions === null) {
        sessions = (async () => {
            const [glue, wasm, yunet, sface] = await Promise.all([glueUrl, wasmUrl, yunetUrl, sfaceUrl].map((url) => readFile(url)));
            ort.env.wasm.wasmBinary = wasm;
            // From file://, a module only loads as a blob.
            ort.env.wasm.wasmPaths = { mjs: URL.createObjectURL(new Blob([glue], { type: 'text/javascript' })) };
            // The film stays with the TV's video chip; one core is left to the app.
            ort.env.wasm.numThreads = Math.max(1, Math.min(3, (self.navigator.hardwareConcurrency || 2) - 1));
            ort.env.logLevel = 'error';
            const options = { executionProviders: ['wasm'] };
            const detector = await ort.InferenceSession.create(new Uint8Array(yunet), options);
            const recogniser = await ort.InferenceSession.create(unpackModel(sface), options);
            return { detector, recogniser };
        })();
        sessions.catch(() => { sessions = null; });
    }
    return sessions;
};

// Faces of a picture, best first: { score, x, y, w, h, points }.
export const findFaces = async (image) => {
    const { detector } = await loadModels();
    const scale = Math.min(SIDE / image.width, SIDE / image.height);
    const context = canvasOf(SIDE, SIDE);
    context.fillStyle = '#000';
    context.fillRect(0, 0, SIDE, SIDE);
    context.drawImage(image, 0, 0, image.width * scale, image.height * scale);
    const result = await detector.run({ input: planes(context, SIDE, [2, 1, 0]) });
    const found = [];
    [8, 16, 32].forEach((stride) => {
        const side = SIDE / stride;
        const [cls, obj, box, points] = ['cls', 'obj', 'bbox', 'kps'].map((name) => result[`${name}_${stride}`].data);
        for (let i = 0; i < side * side; i++) {
            const score = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
            if (score < MIN_SCORE) continue;
            const column = i % side;
            const row = Math.floor(i / side);
            const w = Math.exp(box[i * 4 + 2]) * stride / scale;
            const h = Math.exp(box[i * 4 + 3]) * stride / scale;
            found.push({
                score, w, h,
                x: (column + box[i * 4]) * stride / scale - w / 2,
                y: (row + box[i * 4 + 1]) * stride / scale - h / 2,
                points: LANDMARKS.map((_, j) => [(points[i * 10 + j * 2] + column) * stride / scale, (points[i * 10 + j * 2 + 1] + row) * stride / scale]),
            });
        }
    });
    return found.sort((a, b) => b.score - a.score)
        .reduce((kept, face) => (kept.every((other) => overlap(face, other) <= OVERLAP) ? kept.concat(face) : kept), []);
};

// The face turned upright and scaled onto SFace's landmarks (least squares).
export const describeFace = async (image, face) => {
    const { recogniser } = await loadModels();
    const mean = (points) => [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);
    const [mx, my] = mean(face.points);
    const [ux, uy] = mean(LANDMARKS);
    let a = 0;
    let b = 0;
    let size = 0;
    face.points.forEach(([px, py], i) => {
        const x = px - mx;
        const y = py - my;
        const u = LANDMARKS[i][0] - ux;
        const v = LANDMARKS[i][1] - uy;
        a += x * u + y * v;
        b += x * v - y * u;
        size += x * x + y * y;
    });
    a /= size;
    b /= size;
    const context = canvasOf(FACE, FACE);
    context.setTransform(a, b, -b, a, ux - a * mx + b * my, uy - b * mx - a * my);
    context.drawImage(image, 0, 0);
    const { fc1 } = await recogniser.run({ data: planes(context, FACE, [0, 1, 2]) });
    const length = Math.sqrt(fc1.data.reduce((sum, value) => sum + value * value, 0));
    return Float32Array.from(fc1.data, (value) => value / length);
};
