// State of one core model, kept in React. `action` is dispatched when it
// changes (Load/Unload); new states arrive at most every `throttle` ms so a
// burst of core updates is one render.
import { useEffect, useRef, useState } from 'react';
import { core } from './core';

const useModelState = ({ model, action = null, deps = [], throttle = 100, map = null, initial = null }) => {
    const [state, setState] = useState(initial);
    const mapRef = useRef(map);
    mapRef.current = map;
    const actionRef = useRef(action);
    actionRef.current = action;

    useEffect(() => {
        if (action !== null) core.dispatch(action, model);
    }, [action]);

    useEffect(() => {
        let active = true;
        let timer = null;
        let last = 0;
        let request = 0;
        const read = () => {
            timer = null;
            last = Date.now();
            const current = ++request;
            core.getState(model).then((next) => {
                if (active && current === request) setState(mapRef.current ? mapRef.current(next) : next);
            });
        };
        const onState = (models) => {
            if (models.indexOf(model) === -1 && !deps.some((dep) => models.indexOf(dep) !== -1)) return;
            if (timer !== null) return;
            timer = setTimeout(read, Math.max(0, throttle - (Date.now() - last)));
        };
        const off = core.onState(onState);
        read();
        return () => {
            active = false;
            if (timer !== null) clearTimeout(timer);
            off();
        };
    }, [model]);

    useEffect(() => () => {
        if (actionRef.current !== null) core.dispatch({ action: 'Unload' }, model);
    }, []);

    return state;
};

export default useModelState;
