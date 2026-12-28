import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import useRested from '../src/common/useRested';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it('waits for a value to stop changing, only where asked', () => {
    jest.useFakeTimers();
    let shown;
    const Probe = ({ value, enabled }) => {
        shown = useRested(value, enabled);
        return null;
    };
    const root = createRoot(document.createElement('div'));
    const render = (value, enabled = true) => act(() => root.render(<Probe value={value} enabled={enabled} />));
    render(null);
    render('a');
    act(() => jest.advanceTimersByTime(1));
    expect(shown).toBe('a');
    ['b', 'c', 'd'].forEach((value) => {
        render(value);
        act(() => jest.advanceTimersByTime(160));
        expect(shown).toBe('a');
    });
    act(() => jest.advanceTimersByTime(250));
    expect(shown).toBe('d');
    render('e', false);
    expect(shown).toBe('e');
});
