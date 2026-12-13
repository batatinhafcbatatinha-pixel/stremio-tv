// What each colored key of the remote does in the player, chosen in
// Configurações › Controle remoto and kept on the TV.
const KEY = 'player.colorKeys';

export const COLOR_KEYS = ['red', 'green', 'yellow', 'blue'];
export const KEY_ACTIONS = ['subtitles', 'audio', 'speed', 'tech', 'reactions', 'abRepeat', 'markIntro', 'episodes', 'next', 'none'];
export const DEFAULT_COLOR_KEYS = { red: 'subtitles', green: 'audio', yellow: 'reactions', blue: 'tech' };

export const readColorKeys = () => {
    try {
        const saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
        return COLOR_KEYS.reduce((keys, color) => {
            keys[color] = KEY_ACTIONS.indexOf(saved[color]) >= 0 ? saved[color] : DEFAULT_COLOR_KEYS[color];
            return keys;
        }, {});
    } catch (error) {
        return { ...DEFAULT_COLOR_KEYS };
    }
};

export const saveColorKey = (color, action) => {
    try {
        window.localStorage.setItem(KEY, JSON.stringify({ ...readColorKeys(), [color]: action }));
    } catch (error) {
        // storage unavailable: the default stays
    }
};
