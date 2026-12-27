// The flags of the languages a source is heard in (audioLanguages.js). Drawn:
// neither the TVs nor Windows have the flags among their letters.
import React from 'react';
import styles from './AudioFlags.less';

const pictures = require.context('../assets/flags', false, /\.svg$/);
const FLAGS = pictures.keys().reduce((all, key) => ({ ...all, [key.slice(2, -4)]: pictures(key) }), {});
const MOST = 4;

const AudioFlags = ({ languages }) => (
    <div className={styles.flags}>
        {languages.slice(0, MOST).map((language) => (FLAGS[language] ?
            <img key={language} className={styles.flag} src={FLAGS[language]} alt={language} />
            :
            <span key={language} className={styles.code}>{language}</span>))}
        {languages.length > MOST ? <span className={styles.code}>+{languages.length - MOST}</span> : null}
    </div>
);

export default AudioFlags;
