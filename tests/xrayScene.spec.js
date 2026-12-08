const { parseCues, namedInScene, nameWords } = require('../src/player/xray/scene');


const SRT = `1
00:00:10,000 --> 00:00:12,000
Walt, we need to talk.

2
00:01:30,500 --> 00:01:33,000
<i>Jesse!</i> Get in the car.

3
00:05:00,000 --> 00:05:02,000
The white paint is drying.

4
00:09:00,000 --> 00:09:02,000
Skyler is home.
`;

describe('X-Ray scene from the dialogue (animation)', () => {
    it('reads SRT and VTT cues without tags', () => {
        const cues = parseCues(SRT);
        expect(cues).toHaveLength(4);
        expect(cues[1]).toEqual({ start: 90.5, end: 93, text: 'Jesse! Get in the car.' });
        const vtt = parseCues('WEBVTT\n\n00:01.000 --> 00:02.500\nHello\n');
        expect(vtt).toEqual([{ start: 1, end: 2.5, text: 'Hello' }]);
    });

    it('takes the name words of a character, not titles or common words', () => {
        expect(nameWords('Walter "Walt" White')).toEqual(['Walter', 'Walt', 'White']);
        expect(nameWords('Mr. Self')).toEqual([]);
        expect(nameWords('Agent Hank Schrader')).toEqual(['Hank', 'Schrader']);
    });

    it('finds who the last minutes of dialogue named, most recent first', () => {
        const cues = parseCues(SRT);
        const characters = ['Walter "Walt" White', 'Jesse Pinkman', 'Skyler White', null];
        expect(namedInScene(cues, 100, characters)).toEqual([1, 0]);
        // "white paint" in lower case is not Walter White
        expect(namedInScene(cues, 305, characters, 60)).toEqual([]);
        // nothing from the future: Skyler is named at 9:00
        expect(namedInScene(cues, 400, characters)).not.toContain(2);
        expect(namedInScene(cues, 541, characters, 60)).toEqual([2]);
    });

});
