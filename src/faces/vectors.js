// The cast photos' vectors, kept between films: 4 s of work each on the TV.
const DATABASE = 'xray.faces';
const STORE = 'v1';

let database = null;
const open = () => {
    if (database === null) {
        database = new Promise((resolve, reject) => {
            const request = indexedDB.open(DATABASE, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(STORE);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    return database;
};
const ask = (mode, action) => open().then((db) => new Promise((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
})).catch(() => undefined);

// undefined: never seen; null: a photo without a face.
export const readVector = (photo) => ask('readonly', (store) => store.get(photo));
export const saveVector = (photo, vector) => ask('readwrite', (store) => store.put(vector, photo));
