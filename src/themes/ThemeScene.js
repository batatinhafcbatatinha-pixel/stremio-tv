// The animated picture of the current theme (Vila da Folha), behind the
// screens. Not in the player, where the video covers it. Moving only when
// the option is on (Settings › Theme animations): standing still it costs
// nothing per frame.
import React, { useEffect, useState } from 'react';
import LeafVillage from './scenes/LeafVillage';
import { SCENE_ATTRIBUTE } from './themeSpec';
import { onThemeChange, themeMotion } from '../common/themes';

const SCENES = { 'vila-da-folha': LeafVillage };

const readScene = () => document.documentElement.getAttribute(SCENE_ATTRIBUTE);

const ThemeScene = ({ hidden, className }) => {
    const [scene, setScene] = useState(readScene);
    const [motion, setMotion] = useState(themeMotion);
    useEffect(() => onThemeChange(() => {
        setScene(readScene());
        setMotion(themeMotion());
    }), []);
    const Scene = scene ? SCENES[scene] : null;
    if (!Scene || hidden) return null;
    return <Scene className={className} tv={true} animated={motion} />;
};

export default ThemeScene;
