// The drawings of the seasonal themes (@stremio/themes): the lights at the top
// corners, the texture of the page, the scene of Settings and the logo. Only
// the theme in use is downloaded and drawn.
const art = (id) => ({
    lights: require(`../../assets/seasons/${id}-lights.svg`),
    texture: require(`../../assets/seasons/${id}-texture.svg`),
    scene: require(`../../assets/seasons/${id}-scene.svg`),
    logo: require(`../../assets/seasons/${id}-logo.png`),
});

export default art;
