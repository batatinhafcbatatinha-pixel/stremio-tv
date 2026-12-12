import { sceneFrom, MAX_SCENE } from '../src/player/xray/useXray';

describe('X-Ray scene from the faces answer', () => {
    const cast = [{ actor: 'A' }, { actor: 'B' }, { actor: 'C' }];

    it('keeps named faces, left to right', () => {
        const answer = { faces: [
            { actor: 1, box: [0.6, 0.2, 0.1, 0.2] },
            { actor: null, box: [0.1, 0.2, 0.1, 0.2] },
            { actor: 0, box: [0.3, 0.2, 0.1, 0.2] },
        ] };
        expect(sceneFrom(answer, cast).map((member) => member.actor)).toEqual(['A', 'B']);
    });

    it('shows each actor once and skips incomplete detections', () => {
        const faces = [null, { actor: 1 }, { actor: 0, box: [0.4] }, { actor: 0, box: [0.2] }];
        expect(sceneFrom({ faces }, cast)).toEqual([cast[0]]);
    });

    it('ignores bad answers and caps the list', () => {
        expect(sceneFrom(null, cast)).toEqual([]);
        expect(sceneFrom({ faces: [{ actor: 9, box: [0, 0, 0, 0] }] }, cast)).toEqual([]);
        const many = { faces: Array.from({ length: 6 }, (_, index) => ({ actor: index % 3, box: [index / 10, 0, 0, 0] })) };
        expect(sceneFrom(many, cast).length).toBeLessThanOrEqual(MAX_SCENE);
    });
});
