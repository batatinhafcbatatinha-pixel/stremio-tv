// The side bar of the main screens, as in Stremio's own TV app: icons only,
// the current screen filled. OK opens a screen and moves focus into it; a
// label slides out next to the focused icon.
import React, { useEffect, useState } from 'react';
import classNames from 'classnames';
import Icon from './Icon';
import navigation from '../nav/navigation';
import { go } from '../router';
import { t } from '../common/i18n';
import { currentTheme, onThemeChange } from '../common/themes';
import seasonalArt from '../themes/seasonalArt';
import logo from '../../assets/icon.png';
import styles from './Sidebar.less';

const ITEMS = [
    { route: 'search', href: '/search', icon: 'search', label: 'SEARCH' },
    { route: 'home', href: '/', icon: 'home', label: 'HOME' },
    { route: 'discover', href: '/discover', icon: 'discover', label: 'DISCOVER' },
    { route: 'live', href: '/live', icon: 'tv', label: 'LIVE_TV' },
    { route: 'library', href: '/library', icon: 'library', label: 'LIBRARY' },
    { route: 'addons', href: '/addons', icon: 'addons', label: 'ADDONS' },
    { route: 'settings', href: '/settings', icon: 'settings', label: 'SETTINGS' },
];

// Into the screen once it is on the page (it may mount on this click).
const enterContent = () => {
    let tries = 0;
    const step = () => {
        const before = navigation.current;
        navigation.move('right');
        if (navigation.current === before && ++tries < 10) setTimeout(step, 60);
    };
    requestAnimationFrame(step);
};

const Sidebar = ({ route, user }) => {
    const [theme, setTheme] = useState(currentTheme);
    useEffect(() => onThemeChange(setTheme), []);
    // Entering the bar lands on the current screen.
    useEffect(() => navigation.forget('sidebar'), [route]);

    const open = (item) => () => {
        if (item.route !== route) go(item.href);
        enterContent();
    };
    const avatar = user && typeof user.avatar === 'string' && user.avatar.length > 0 ? user.avatar : null;
    return (
        <nav className={styles.sidebar}>
            <img className={styles.logo} src={theme.seasonal ? seasonalArt(theme.id).logo : logo} alt={''} />
            <div className={styles.items} data-nav={'sidebar'}>
                {ITEMS.map((item) => {
                    const active = item.route === route;
                    return (
                        <div
                            key={item.route}
                            className={classNames(styles.item, { [styles.active]: active })}
                            data-nav-item={''}
                            data-nav-key={item.route}
                            data-nav-default={active ? '' : undefined}
                            onClick={open(item)}
                        >
                            <Icon name={active ? item.icon : `${item.icon}-outline`} className={styles.icon} />
                            <span className={styles.label}>{t(item.label)}</span>
                        </div>
                    );
                })}
            </div>
            <div className={styles.account} data-nav={'sidebar-account'}>
                <div className={styles.item} data-nav-item={''} onClick={() => go(user ? '/settings' : '/intro')}>
                    {
                        avatar ?
                            <img className={styles.avatar} src={avatar} alt={''} />
                            :
                            <Icon name={user ? 'person' : 'person-outline'} className={styles.icon} />
                    }
                    <span className={styles.label}>{user ? user.email : t('SIGN_IN')}</span>
                </div>
            </div>
        </nav>
    );
};

export default React.memo(Sidebar);
