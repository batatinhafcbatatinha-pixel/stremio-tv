// "Ends at 22:47". The clock goes on while the film is paused, so it is worked
// out again by itself and not only when the player moves.
import React, { useEffect, useReducer, useRef } from 'react';
import { endOf } from '../common/endTime';
import { t, isPortuguese } from '../common/i18n';

const EVERY_MS = 10000;

const EndTime = ({ remaining, speed, className }) => {
    const [, refresh] = useReducer((count) => count + 1, 0);
    const known = remaining > 0;
    useEffect(() => {
        if (!known) return undefined;
        const timer = setInterval(refresh, EVERY_MS);
        return () => clearInterval(timer);
    }, [known]);
    const end = useRef(null);
    end.current = endOf(end.current, Date.now(), remaining, speed);
    if (end.current === null) return null;
    const time = new Date(end.current).toLocaleTimeString(isPortuguese() ? 'pt-BR' : [], { hour: '2-digit', minute: '2-digit' });
    return <div className={className}>{t('ENDS_AT', { time })}</div>;
};

export default EndTime;
