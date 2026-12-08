// Statistics: how much was watched on this account (the library the core
// keeps on this TV): totals, the last 12 months, by type, most watched.
import React, { useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import Poster from '../components/Poster';
import { t } from '../common/i18n';
import { typeName } from '../common/types';
import { readItems, computeStats, formatHours } from '../common/watchStats';
import { tasteFromCache, fetchSeedMetas, seedsFrom } from '../common/tasteProfile';
import page from './Page.less';
import styles from './Stats.less';

const TYPES = ['movie', 'series', 'tv', 'other'];

const Stats = () => {
    // Read once per visit: the library changes while watching, not here.
    const items = useMemo(() => readItems(), []);
    const stats = useMemo(() => computeStats(items), [items]);
    // Favourite genres and people: Cinemeta's meta of the watched titles
    // (cached; the missing ones are fetched once), as in the web.
    const [taste, setTaste] = useState(() => tasteFromCache(items));
    useEffect(() => {
        let cancelled = false;
        fetchSeedMetas(seedsFrom(items)).then(() => {
            if (!cancelled) setTaste(tasteFromCache(items));
        }).catch(() => null);
        return () => {
            cancelled = true;
        };
    }, [items]);
    const months = t('MONTHS_SHORT').split(',');
    const tallest = Math.max(1, ...stats.months.map((month) => month.hours));
    const types = TYPES.filter((type) => stats.byType[type] && (type !== 'other' || stats.byType[type].hours >= 1 / 60));
    const open = (item) => () => {
        window.location.hash = `/detail/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}`;
    };

    return (
        <div className={page.page}>
            <div className={classNames(page.scroll, styles.scroll)}>
                <div className={page.header}><h1 className={page.title}>{t('STATS')}</h1></div>
                {
                    stats.titles === 0 ?
                        <div className={page.message}>{t('STATS_EMPTY')}</div>
                        :
                        <div className={styles.body}>
                            <div className={styles.totals}>
                                <div className={styles.total}><span className={styles.number}>{formatHours(stats.hours)}</span><span className={styles.caption}>{t('STATS_WATCHED')}</span></div>
                                <div className={styles.total}><span className={styles.number}>{stats.titles}</span><span className={styles.caption}>{t('STATS_TITLES')}</span></div>
                                <div className={styles.total}><span className={styles.number}>{stats.completed}</span><span className={styles.caption}>{t('STATS_COMPLETED')}</span></div>
                                <div className={styles.total}><span className={styles.number}>{stats.thisYear}</span><span className={styles.caption}>{t('STATS_THIS_YEAR')}</span></div>
                            </div>
                            <div className={styles.columns}>
                                <div className={styles.months}>
                                    <div className={styles.heading}>{t('STATS_MONTHS')}</div>
                                    <div className={styles.chart}>
                                        {stats.months.map((month) => (
                                            <div key={month.key} className={styles.month}>
                                                <span className={styles.amount}>{month.hours > 0 ? formatHours(month.hours) : ''}</span>
                                                <div className={styles.track}>
                                                    <div className={styles.bar} style={{ height: `${Math.round((month.hours / tallest) * 100)}%` }} />
                                                </div>
                                                <span className={styles.label}>{months[month.date.getMonth()]}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className={styles.types}>
                                    <div className={styles.heading}>{t('STATS_BY_TYPE')}</div>
                                    {types.map((type) => (
                                        <div key={type} className={styles.type}>
                                            <span className={styles.typeName}>{type === 'other' ? t('STATS_OTHER') : typeName(type)}</span>
                                            <span className={styles.typeHours}>{formatHours(stats.byType[type].hours)}</span>
                                            <span className={styles.typeTitles}>{stats.byType[type].titles} {t('STATS_TITLES')}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            {taste !== null && taste.genres.length > 0 ?
                                <div className={styles.taste}>
                                    <div className={styles.tasteGroup}>
                                        <div className={styles.heading}>{t('STATS_GENRES')}</div>
                                        <div className={styles.chips}>{taste.genres.slice(0, 6).map(({ name }) => <span key={name} className={styles.chip}>{name}</span>)}</div>
                                    </div>
                                    {taste.people.length > 0 ?
                                        <div className={styles.tasteGroup}>
                                            <div className={styles.heading}>{t('STATS_PEOPLE')}</div>
                                            <div className={styles.chips}>{taste.people.slice(0, 6).map(({ name }) => <span key={name} className={styles.chip}>{name}</span>)}</div>
                                        </div>
                                        :
                                        null}
                                </div>
                                :
                                null}
                            <div className={styles.heading}>{t('STATS_TOP')}</div>
                            <div className={styles.topViewport} data-nav={'stats-top'} data-nav-autofocus={''}>
                                <div className={styles.top} data-nav-scroll={'x'}>
                                    {stats.top.map((item, index) => (
                                        <div key={item.id} className={styles.topItem}>
                                            <Poster index={index} item={item} shape={'poster'} showImage={true} onClick={open(item)} />
                                            <div className={styles.topHours}>{formatHours(item.hours)}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                }
            </div>
        </div>
    );
};

export default Stats;
