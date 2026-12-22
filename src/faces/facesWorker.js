// X-Ray on the TV: who is in a scene, without a PC.
//   { cast: [{ actor, photo }] }        learns the faces, in the background
//   { hold }                            stops the learning, or goes on with it
//   { id, picture, cast }               -> { id, faces: [{ actor, score, box }], done }
// A pause goes first: the photos wait for it, and only those still missing
// are looked at. Names are sent one by one, the biggest face first.
import { describeFace, findFaces, loadModels } from './models';
import { nameFace, recognisable } from './match';
import { readVector, saveVector } from './vectors';

const PHOTO_WIDTH = 400;

const known = new Map();
let latest = 0;
let wanted = [];
let learning = false;
let held = false;
let busy = Promise.resolve();
// The models run one thing at a time.
const inTurn = (work) => {
    const result = busy.then(work);
    busy = result.catch(() => undefined);
    return result;
};

const picture = async (photo) => {
    const response = await fetch(photo);
    if (!response.ok) throw new Error(`photo ${response.status}`);
    const image = await createImageBitmap(await response.blob());
    if (image.width >= PHOTO_WIDTH) return image;
    const canvas = new OffscreenCanvas(PHOTO_WIDTH, Math.round(image.height * PHOTO_WIDTH / image.width));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
};

const learn = async (photo) => {
    if (known.has(photo)) return;
    const saved = await readVector(photo);
    if (saved !== undefined) {
        known.set(photo, saved);
        return;
    }
    let image;
    try {
        image = await picture(photo);
    } catch (error) {
        known.set(photo, null); // asked again in the next film
        return;
    }
    await inTurn(async () => {
        const faces = await findFaces(image);
        const biggest = faces.reduce((best, face) => (!best || face.w * face.h > best.w * best.h ? face : best), null);
        known.set(photo, biggest ? await describeFace(image, biggest) : null);
    });
    saveVector(photo, known.get(photo));
};

const learnAll = async () => {
    if (learning) return;
    learning = true;
    while (wanted.length > 0 && !held) {
        const photo = wanted.shift();
        await learn(photo).catch(() => known.set(photo, null));
    }
    learning = false;
};

const look = async ({ id, picture: scene, cast }) => {
    const canvas = await createImageBitmap(scene);
    if (id !== latest) return;
    const vectors = () => cast.map(({ photo }) => known.get(photo) || null);
    const seen = [];
    const answer = (done) => {
        const faces = seen.map(({ box, vector }) => ({ box, ...nameFace(vector, vectors()) })).filter((face) => Number.isInteger(face.actor));
        self.postMessage({ id, faces, done });
    };
    await inTurn(async () => {
        const faces = (await findFaces(canvas)).filter(recognisable).sort((a, b) => b.w * b.h - a.w * a.h);
        for (const face of faces) {
            if (id !== latest) return;
            seen.push({ box: [face.x, face.y, face.w, face.h].map(Math.round), vector: await describeFace(canvas, face) });
            answer(false);
        }
    });
    // Photos not seen yet: the names get in as each is learnt.
    for (const { photo } of cast) {
        if (id !== latest) return;
        if (seen.length === 0 || !photo || known.has(photo)) continue;
        await learn(photo).catch(() => known.set(photo, null));
        answer(false);
    }
    if (id === latest) answer(true);
};

self.onmessage = ({ data }) => {
    if (data.hold !== undefined) {
        held = data.hold;
        if (!held) learnAll();
        return;
    }
    if (data.id !== undefined) latest = data.id;
    if (data.picture) {
        look(data).catch((error) => self.postMessage({ id: data.id, error: String(error && error.message || error) }));
        return;
    }
    if (data.cast) {
        loadModels().catch(() => undefined);
        wanted = data.cast.map(({ photo }) => photo).filter((photo) => photo && !known.has(photo));
        learnAll();
    }
};
