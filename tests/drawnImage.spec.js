import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import DrawnImage, { coverCrop } from '../src/components/DrawnImage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it('covers the box without stretching the picture', () => {
    expect(coverCrop({ width: 300, height: 450 }, 100, 150)).toEqual([0, 0, 300, 450]);
    expect(coverCrop({ width: 400, height: 400 }, 100, 200)).toEqual([100, 0, 200, 400]);
});

it('draws the picture once, gives its memory back, and shows the fallback when it fails', () => {
    const images = [];
    const drawImage = jest.fn();
    jest.spyOn(window, 'Image').mockImplementation(() => {
        const image = { naturalWidth: 300, naturalHeight: 450, removeAttribute: jest.fn() };
        images.push(image);
        return image;
    });
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => run());
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage });
    const container = document.createElement('div');
    const root = createRoot(container);
    const show = (url) => act(() => root.render(url ? <DrawnImage key={url} url={url} className={'image'} waiting={'waiting'} fallback={<p>Name</p>} /> : null));
    show('a');
    const canvas = container.querySelector('canvas');
    expect(canvas.className).toContain('waiting');
    act(() => images[0].onload());
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(canvas.width).toBe(173);
    expect(canvas.className).not.toContain('waiting');
    show(null);
    expect(canvas.width).toBe(0);
    expect(images[0].onload).toBe(null);
    show('b');
    act(() => images[1].onerror());
    expect(container.textContent).toBe('Name');
});
