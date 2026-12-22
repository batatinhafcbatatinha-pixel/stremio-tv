// Pictures of the seek strip: { id, url, seconds, width } -> { id, blob, time }.
import { createSceneReader } from './sceneReader';

let reader = null;
let source = null;
// Without an id it only opens the film, ahead of the first scene.
self.onmessage = async ({ data: { id, url, seconds, width } }) => {
    try {
        if (source !== url) {
            if (reader) reader.close();
            reader = createSceneReader(url);
            source = url;
        }
        if (id === undefined) return;
        const { canvas, time } = await reader.at(seconds, width);
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
        self.postMessage({ id, blob, time });
    } catch (error) {
        if (source === url && reader && id !== undefined) {
            reader.ready.catch(() => { source = null; });
        }
        self.postMessage({ id, error: String(error && error.message || error) });
    }
};
