// A line of subtitles over a 16:9 scene, drawn as the player draws them
// (stremio-video's HTML subtitles: size/25 vmin of the picture, outline as a
// text shadow, offset from the bottom in %). Text and a gradient only:
// nothing to load or decode on the TV.
import React from 'react';
import { t } from '../common/i18n';
import styles from './SubtitlePreview.less';

// The scene's height: 9/16 of its width, which Picker.less sets.
const SCENE_HEIGHT = '((100vw - 42rem) * 0.5625)';

const SubtitlePreview = ({ size = 100, offset = 5, textColor, backgroundColor, outlineColor }) => {
    const outline = outlineColor || '#000000';
    return (
        <div className={styles.scene}>
            <div className={styles.line} style={{ bottom: `${Math.max(0, Math.min(100, offset))}%` }}>
                <span
                    className={styles.text}
                    style={{
                        fontSize: `calc(${SCENE_HEIGHT} * ${Math.floor(size / 25) / 100})`,
                        color: textColor || '#FFFFFF',
                        backgroundColor: backgroundColor || 'transparent',
                        textShadow: `-0.06em -0.06em 0.08em ${outline}, 0.06em -0.06em 0.08em ${outline}, -0.06em 0.06em 0.08em ${outline}, 0.06em 0.06em 0.08em ${outline}`,
                    }}
                >
                    {t('SUBTITLES_PREVIEW_LINE')}
                </span>
            </div>
        </div>
    );
};

export default SubtitlePreview;
