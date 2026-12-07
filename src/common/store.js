// A tiny observable value: the hero listens to the focused item without the
// whole screen re-rendering on every arrow press.
import { useEffect, useState } from 'react';

export const createStore = (initial) => {
    let value = initial;
    const listeners = new Set();
    return {
        get: () => value,
        set(next) {
            if (next === value) return;
            value = next;
            listeners.forEach((listener) => listener(value));
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
};

export const useStore = (store) => {
    const [value, setValue] = useState(store.get());
    useEffect(() => {
        setValue(store.get());
        return store.subscribe(setValue);
    }, [store]);
    return value;
};
