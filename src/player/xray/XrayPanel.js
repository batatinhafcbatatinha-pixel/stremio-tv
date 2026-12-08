// X-Ray on pause, as streaming apps show it: who is on screen, with photo
// and character. Only people recognised by face; never the whole cast.
import React from 'react';
import classNames from 'classnames';
import styles from './XrayPanel.less';

const XrayPanel = ({ scene, visible }) => (
    <div className={classNames(styles.xray, { [styles.hidden]: !visible || scene.length === 0 })} aria-hidden={!visible}>
        <div className={styles.heading}>X-Ray</div>
        {scene.map((member) => (
            <div key={member.actor} className={styles.person}>
                <div className={styles.photo}>
                    {member.photo ? <img src={member.photo} alt={''} /> : <span>{member.actor.slice(0, 1)}</span>}
                </div>
                <div className={styles.names}>
                    <div className={styles.actor}>{member.actor}</div>
                    {member.character ? <div className={styles.character}>{member.character}</div> : null}
                </div>
            </div>
        ))}
    </div>
);

export default XrayPanel;
