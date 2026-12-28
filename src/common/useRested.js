// A value once it stops changing. With an arrow held down, 6 rows go by per
// second, and the 2018 LG decodes the pictures of each faster than it lets go
// of the last ones: up and down Discover ended the app (240 -> 319 MB in 9 s).
// There, pictures wait for the focus to rest; the other TVs do not wait.
import { useEffect, useState } from 'react';
import { SMALL_TV } from './smallTv';

const REST_MS = 250;

const useRested = (value, enabled = SMALL_TV) => {
    const [rested, setRested] = useState(value);
    const waits = enabled && rested !== null;
    useEffect(() => {
        if (!enabled) return undefined;
        const timer = setTimeout(() => setRested(value), waits ? REST_MS : 0);
        return () => clearTimeout(timer);
    }, [value]);
    return enabled ? rested : value;
};

export default useRested;
