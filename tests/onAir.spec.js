import { programmeAt } from '../src/common/onAir';

describe('programme on air', () => {
    const videos = [
        { title: 'Jornal', startTime: '2026-12-08T12:00:00Z', endTime: '2026-12-08T13:00:00Z' },
        { title: 'Filme', startTime: '2026-12-08T13:00:00Z', endTime: '2026-12-08T15:00:00Z' },
    ];
    it('finds the one on air, its progress and the minutes left', () => {
        const now = Date.parse('2026-12-08T13:30:00Z');
        expect(programmeAt(videos, now)).toMatchObject({ title: 'Filme', progress: 0.25, minutesLeft: 90 });
    });
    it('is null between guides or without one', () => {
        expect(programmeAt(videos, Date.parse('2026-12-08T16:00:00Z'))).toBe(null);
        expect(programmeAt(undefined)).toBe(null);
        expect(programmeAt([{ title: 'Sem programação', startTime: '2026-12-08T12:00:00Z', endTime: '2026-12-08T18:00:00Z' }], Date.parse('2026-12-08T13:00:00Z'))).toBe(null);
    });
});
