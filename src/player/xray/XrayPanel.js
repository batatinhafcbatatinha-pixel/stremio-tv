// X-Ray on pause, as streaming apps show it: who is on screen, with photo
// and character. Only people recognised by face (animation: characters
// named in the dialogue, with their voices); never the whole cast.
import React from 'react';
import classNames from 'classnames';
import { t } from '../../common/i18n';
import styles from './XrayPanel.less';

const XrayPanel = ({ scene, visible, voices = false, dubbed = false }) => (
    <div className={classNames(styles.xray, { [styles.hidden]: !visible || scene.length === 0 })} aria-hidden={!visible}>
        <div className={styles.heading}>{voices ? `X-Ray · ${t(dubbed ? 'XRAY_DUB' : 'XRAY_VOICES')}` : 'X-Ray'}</div>
        {scene.map((member) => (
            <div key={`${member.actor}-${member.character}`} className={styles.person}>
                <div className={styles.photo}>
                    {member.photo ? <img src={member.photo} alt={''} /> : <span>{member.actor.slice(0, 1)}</span>}
                </div>
                <div className={styles.names}>
                    {voices ? <div className={styles.actor}>{member.character || member.actor}</div> : <div className={styles.actor}>{member.actor}</div>}
                    {voices ?
                        <div className={styles.character}>{dubbed && member.dubber ? member.dubber : member.actor}</div>
                        :
                        member.character ? <div className={styles.character}>{member.character}</div> : null}
                </div>
            </div>
        ))}
    </div>
);

export default XrayPanel;
