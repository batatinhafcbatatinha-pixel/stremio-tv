// A picture for the 2018 LG, copied into a canvas at the size it is shown.
// Its browser keeps up to a thousand decoded <img>s after they leave the page,
// each at its own size and again at the size shown (0.7 MB a poster): going
// through posters filled the memory until the TV closed the app. The canvas
// holds 0.18 MB, given back at once when the poster goes.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createDrawQueue } from '../common/imageQueue';

const draws = createDrawQueue({ perFrame: 2, schedule: (run) => requestAnimationFrame(run) });

// The part of a picture that covers a box of width x height.
export const coverCrop = (image, width, height) => {
    const scale = Math.max(width / image.width, height / image.height);
    const sw = Math.min(image.width, width / scale);
    const sh = Math.min(image.height, height / scale);
    return [(image.width - sw) / 2, (image.height - sh) / 2, sw, sh];
};

const DrawnImage = ({ url, className, waiting, fallback }) => {
    const ref = useRef(null);
    const [state, setState] = useState(null);
    useLayoutEffect(() => {
        const element = ref.current;
        const image = new Image();
        let unqueue = null;
        image.onload = () => {
            unqueue = draws.add(() => {
                unqueue = null;
                // The box, or a poster's while the screen is hidden.
                const width = element.clientWidth || 173;
                const height = element.clientHeight || 256;
                element.width = width;
                element.height = height;
                element.getContext('2d').drawImage(image, ...coverCrop({ width: image.naturalWidth, height: image.naturalHeight }, width, height), 0, 0, width, height);
                setState('shown');
            });
        };
        image.onerror = () => setState('failed');
        image.src = url;
        return () => {
            image.onload = null;
            image.onerror = null;
            // Stops a download nobody waits for.
            image.removeAttribute('src');
            if (unqueue) unqueue();
            element.width = 0;
            element.height = 0;
        };
    }, [url]);
    if (state === 'failed') return fallback;
    return <canvas ref={ref} className={`${className} ${state === 'shown' ? '' : waiting}`} width={0} height={0} />;
};

export default DrawnImage;
