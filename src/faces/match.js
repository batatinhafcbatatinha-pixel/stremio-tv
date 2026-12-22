// Which actor a face is, with the rules of stremio-subgen: close enough and
// clear of the second, or a little less close and well clear of it.
const MIN_FACE = 36;
const FRONTAL = 0.28;

const nameFace = (vector, cast) => {
    const scores = cast
        .map((known, actor) => ({ actor, score: known ? known.reduce((sum, value, i) => sum + value * vector[i], 0) : -1 }))
        .sort((a, b) => b.score - a.score);
    const [first, second = { score: -1 }] = scores;
    if (!first) return null;
    const lead = first.score - second.score;
    const sure = (first.score >= 0.363 && lead >= 0.05) || (second.score > -1 && first.score >= 0.28 && lead >= 0.12);
    return sure ? first : null;
};

// Too small, or seen from the side (the eyes nearly at the same place).
const recognisable = (face) => face.w >= MIN_FACE && face.h >= MIN_FACE && Math.abs(face.points[1][0] - face.points[0][0]) / face.w >= FRONTAL;

module.exports = { nameFace, recognisable };
