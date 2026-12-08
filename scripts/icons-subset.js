// The icon pack ships every icon (~350 KB in the bundle the TV parses at
// start); the app uses a handful. This writes src/vendor/icons.json with the
// icons named anywhere in src (any quoted name of the pack, plus its
// "-outline" twin, which the sidebar builds). Run after using a new icon:
//   node scripts/icons-subset.js
// (tests/icons.spec.js fails when one is missing.)
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

const allIcons = () => {
    const source = fs.readFileSync(require.resolve('@stremio/stremio-icons/react/dist/index.js', { paths: [root] }), 'utf8');
    const start = source.indexOf('var icons_default = ') + 'var icons_default = '.length;
    const end = source.indexOf('};\n', start) + 1;
    // eslint-disable-next-line no-new-func
    return new Function(`return (${source.slice(start, end)});`)();
};

const sourceFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : sourceFiles(full);
    return /\.js$/.test(entry.name) ? [full] : [];
});

const usedNames = (icons) => {
    const names = new Set();
    sourceFiles(path.join(root, 'src')).forEach((file) => {
        const text = fs.readFileSync(file, 'utf8');
        (text.match(/'[a-z0-9-]+'|"[a-z0-9-]+"|`[a-z0-9-]+`/g) || []).forEach((quoted) => {
            const name = quoted.slice(1, -1);
            if (icons[name]) names.add(name);
            if (icons[`${name}-outline`]) names.add(`${name}-outline`);
        });
    });
    return Array.from(names).sort();
};

module.exports = { allIcons, usedNames };

if (require.main === module) {
    const icons = allIcons();
    const names = usedNames(icons);
    const subset = {};
    names.forEach((name) => {
        subset[name] = icons[name];
    });
    fs.writeFileSync(path.join(root, 'src', 'vendor', 'icons.json'), `${JSON.stringify(subset)}\n`);
    console.log(`${names.length} of ${Object.keys(icons).length} icons: ${names.join(', ')}`);
}
