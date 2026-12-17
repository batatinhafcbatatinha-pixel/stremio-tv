// A filter on top of a catalog: what it is set to, and a chevron. OK opens
// its Picker.
import React from 'react';
import classNames from 'classnames';
import Icon from './Icon';
import styles from './FilterButton.less';

const FilterButton = ({ label, value, onClick, navKey, active = false, className }) => (
    <div className={classNames(styles.filter, className, { [styles.active]: active })} data-nav-item={''} data-nav-key={navKey} onClick={onClick}>
        {label ? <span className={styles.label}>{label}</span> : null}
        <span className={styles.value}>{value}</span>
        <Icon name={'caret-down'} className={styles.caret} />
    </div>
);

export default FilterButton;
