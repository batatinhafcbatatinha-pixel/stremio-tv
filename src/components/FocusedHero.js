// The hero of a screen of posters: the title in focus (kept in a store, so
// moving along the posters does not re-render the screen). Titles that come
// without synopsis or artwork get them from Cinemeta.
import React, { useEffect, useState } from 'react';
import Hero from './Hero';
import { useStore } from '../common/store';
import { loadMetaPreview } from '../common/metaPreview';

const FocusedHero = ({ store }) => {
    const item = useStore(store);
    const [extra, setExtra] = useState(null);
    useEffect(() => {
        setExtra(null);
        if (!item || (item.description && item.background)) return undefined;
        let cancelled = false;
        loadMetaPreview(item.type, item.id).then((meta) => {
            if (!cancelled && meta) setExtra(meta);
        });
        return () => {
            cancelled = true;
        };
    }, [item]);
    const shown = item && extra ? { ...extra, ...item, description: item.description || extra.description, background: item.background || extra.background, logo: item.logo || extra.logo } : item;
    return <Hero item={shown} background={shown?.background ?? null} />;
};

export default FocusedHero;
