// In place of useSeekFrames and useSpriteFrames in the package for the
// 2018-2019 LGs (webpack.config.js): they cannot make the seek strip.
const NONE = { available: false, possible: false, onTv: false, frameAt: () => null, timeAt: () => null };

export default () => NONE;
