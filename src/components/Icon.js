// The icons of @stremio/stremio-icons the app uses (src/vendor/icons.json,
// written by scripts/icons-subset.js), drawn as the pack draws them. The full
// pack is ~350 KB of paths the TV would parse at every start.
import React from 'react';
import icons from '../vendor/icons.json';

const Icon = React.memo(({ name, className }) => {
    const icon = icons[name];
    if (!icon) return null;
    return (
        <svg className={className} viewBox={icon.viewBox}>
            {icon.paths.map((path, index) => <path key={index} d={path.d} style={path.style} />)}
        </svg>
    );
});

export default Icon;
