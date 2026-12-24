// One range of the film, dropped as soon as enough of it came.
export const rangeOf = (url, signal) => async (start, length, enough) => {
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
