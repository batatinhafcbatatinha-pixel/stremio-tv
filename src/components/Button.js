// A focusable button for the remote: Enter (or a click) runs onClick.
import React from 'react';
import classNames from 'classnames';
import Icon from './Icon';
import styles from './Button.less';

const Button = ({ className, icon, label, onClick, isDefault, navKey, variant = 'pill', disabled }) => (
    <div
        className={classNames(className, styles.button, styles[variant], { [styles.disabled]: disabled })}
        data-nav-item={''}
        data-nav-key={navKey}
        data-nav-default={isDefault ? '' : undefined}
        data-nav-disabled={disabled ? '' : undefined}
        onClick={disabled ? undefined : onClick}
    >
        {icon ? <Icon name={icon} className={styles.icon} /> : null}
        {label ? <span className={styles.label}>{label}</span> : null}
    </div>
);

export default Button;
