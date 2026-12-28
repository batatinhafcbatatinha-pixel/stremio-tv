// The picture of the current theme (Vila da Folha, the seasonal ones), behind
// the screens. Not in the player, where the video covers it. Moving only when
// the option is on (Settings › Theme animations): standing still it costs
// nothing per frame.
import React, { useEffect, useState } from 'react';
import LeafVillage from './scenes/LeafVillage';
import SeasonalScene from './SeasonalScene';
import { SCENE_ATTRIBUTE } from './themeSpec';
import { currentTheme, onThemeChange, themeMotion } from '../common/themes';

const SCENES = { 'vila-da-folha': LeafVillage };

const readScene = () => document.documentElement.getAttribute(SCENE_ATTRIBUTE);

const ThemeScene = ({ hidden, route, className }) => {
    const [scene, setScene] = useState(readScene);
    const [theme, setTheme] = useState(currentTheme);
    const [motion, setMotion] = useState(themeMotion);
    useEffect(() => onThemeChange(() => {
        setScene(readScene());
        setTheme(currentTheme());
        setMotion(themeMotion());
    }), []);
    if (theme.seasonal && !hidden) return <SeasonalScene id={theme.id} route={route} className={className} />;
    const Scene = scene ? SCENES[scene] : null;
    if (!Scene || hidden) return null;
    return <Scene className={className} tv={true} animated={motion} />;
};

export default ThemeScene;
