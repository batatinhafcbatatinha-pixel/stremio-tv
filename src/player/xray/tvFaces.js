// The TV's own face recognition (src/faces/facesWorker.js). One worker for
// the whole session: its models take seconds to load.
let worker = null;
let last = 0;
let current = null;

const start = () => {
    if (worker === null) {
        worker = new Worker('scripts/faces.js');
        worker.onmessage = ({ data }) => {
            if (current && data.id === current.id) current.onAnswer(data);
        };
        worker.onerror = () => {
            worker = null;
            if (current) current.onAnswer({ id: current.id, error: 'worker' });
        };
    }
    return worker;
};

const plain = (cast) => cast.map(({ actor, photo }) => ({ actor, photo }));

export const learnCast = (cast) => start().postMessage({ cast: plain(cast) });

// The seek strip goes first: with both at work, its first picture of a 4K film
// took 15 s on the Samsung. The learning goes on a moment after it.
let resume;
export const holdLearning = (held) => {
    clearTimeout(resume);
    if (held) {
        if (worker) worker.postMessage({ hold: true });
    } else {
        resume = setTimeout(() => worker && worker.postMessage({ hold: false }), 3000);
    }
};

// `picture` is the scene (a promise of a blob). Calls onAnswer({ faces, done }
// or { error }) as names come; returns a cancel.
export const askFaces = ({ picture, cast, onAnswer }) => {
    last += 1;
    const id = last;
    current = { id, onAnswer };
    picture.then((blob) => {
        if (current && current.id === id) start().postMessage({ id, picture: blob, cast: plain(cast) });
    }, (error) => {
        if (current && current.id === id) onAnswer({ id, error: String(error && error.message || error) });
    });
    return () => {
        if (current && current.id === id) current = null;
        // Playback goes on: whatever was left of this scene is dropped.
        if (worker) worker.postMessage({ id: ++last });
    };
};
