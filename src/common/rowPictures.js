// Which posters of a row keep their picture: the ones on screen and a few
// ahead, never more than BEHIND + ahead + 1.
const BEHIND = 2;
// Posters that fit across the screen, the ones cut at its edges included.
const ON_SCREEN = 10;

// The focused poster stands at the left while the row scrolls. At the end the
// row stops and the focus walks to the right, with a screenful behind it.
const firstPicture = (focus, length) => Math.max(0, Math.min(focus - BEHIND, length - ON_SCREEN));

module.exports = { firstPicture };
