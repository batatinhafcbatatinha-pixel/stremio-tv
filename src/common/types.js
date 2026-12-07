// Display names of content types and library sorts.
import { t } from './i18n';

export const typeName = (type) => {
    if (type === null || type === undefined) return t('TYPE_ALL');
    const key = `TYPE_${type}`;
    const name = t(key);
    return name === key ? type.charAt(0).toUpperCase() + type.slice(1) : name;
};

export const sortName = (sort) => {
    const key = `SORT_${sort}`;
    const name = t(key);
    return name === key ? sort : name;
};
