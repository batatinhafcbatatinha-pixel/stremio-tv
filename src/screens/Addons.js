// Addons, after the web app's screen: the installed ones (turned off, they
// stay in the account; removed, they leave it), Stremio's list of others, and
// installing from an address. OK on a row opens what can be done with it.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { core } from '../core/core';
import useModelState from '../core/useModelState';
import { t } from '../common/i18n';
import { disabledAddons, isAddonDisabled, onDisabledAddons, setAddonDisabled } from '../common/disabledAddons';
import { failingAddons, onFailingAddons } from '../common/failingAddons';
import Picker from '../components/Picker';
import Dialog from '../components/Dialog';
import TextPrompt from '../components/TextPrompt';
import page from './Page.less';
import styles from './Addons.less';

const REMOTE = {
    action: 'Load',
    args: {
        model: 'CatalogWithFilters',
        args: { request: { base: 'https://v3-cinemeta.strem.io/manifest.json', path: { resource: 'addon_catalog', type: 'all', id: 'community', extra: [] } } },
    },
};
// Rows drawn at a time: the list has hundreds.
const PAGE = 30;

// Where it runs. Never the whole address: it may carry a debrid key.
const hostOf = (transportUrl) => {
    try {
        return new URL(transportUrl).host;
    } catch (error) {
        return '';
    }
};

const AddonRow = ({ addon, value, dim, failing, onClick }) => {
    const { name, description, logo } = addon.manifest;
    const [failed, setFailed] = useState(false);
    return (
        <div className={classNames(styles.row, { [styles.dim]: dim })} data-nav-item={''} data-nav-key={addon.transportUrl} onClick={onClick}>
            <div className={styles.logo}>
                {logo && !failed ? <img src={logo} alt={''} onError={() => setFailed(true)} /> : <span>{(name || '?').charAt(0).toUpperCase()}</span>}
            </div>
            <div className={styles.text}>
                <div className={styles.name}>{name}</div>
                {failing ? <div className={styles.failing}><span className={styles.mark}>!</span>{t('ADDON_FAILING')}</div> : null}
                <div className={styles.description}>{[hostOf(addon.transportUrl), description].filter(Boolean).join('  ·  ')}</div>
            </div>
            <span className={styles.value}>{value}</span>
        </div>
    );
};

const Addons = ({ active, addons }) => {
    const remote = useModelState({ model: 'remote_addons', action: REMOTE });
    const [off, setOff] = useState(disabledAddons);
    useEffect(() => onDisabledAddons(setOff), []);
    const [failing, setFailing] = useState(failingAddons);
    useEffect(() => onFailingAddons(setFailing), []);
    const [picked, setPicked] = useState(null);
    const [removing, setRemoving] = useState(null);
    const [count, setCount] = useState(PAGE);
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const installed = addons || [];
    const content = remote && remote.catalog ? remote.catalog.content : null;
    const others = useMemo(() => {
        if (!content || content.type !== 'Ready') return [];
        const mine = new Set(installed.map((addon) => addon.transportUrl));
        return content.content.filter((addon) => !mine.has(addon.transportUrl));
    }, [content, addons]);

    const install = (addon) => core.dispatch({ action: 'Ctx', args: { action: 'InstallAddon', args: addon } });
    const uninstall = (addon) => {
        core.dispatch({ action: 'Ctx', args: { action: 'UninstallAddon', args: addon } });
        if (isAddonDisabled(addon.transportUrl)) setAddonDisabled(addon.transportUrl, false);
    };
    const closeAdding = useCallback(() => {
        setAdding(false);
        setError(null);
        setBusy(false);
    }, []);
    const addFrom = (value) => {
        const transportUrl = value.trim().replace(/^stremio:\/\//, 'https://');
        setBusy(true);
        setError(null);
        fetch(transportUrl).then((response) => response.json()).then((manifest) => {
            if (!manifest || !manifest.id || !manifest.name) throw new Error('not a manifest');
            closeAdding();
            setPicked({ install: true, addon: { transportUrl, manifest, flags: { official: false, protected: false } } });
        }).catch(() => {
            setBusy(false);
            setError(t('ADDON_LINK_FAILED'));
        });
    };

    const needsSetup = picked && picked.install && picked.addon.manifest.behaviorHints && picked.addon.manifest.behaviorHints.configurationRequired;
    const options = !picked ? [] : picked.install ? [
        ...(needsSetup ? [] : [{ value: 'install', label: t('EXT_INSTALL'), detail: hostOf(picked.addon.transportUrl) }]),
        { value: 'cancel', label: t('CANCEL'), detail: needsSetup ? t('ADDON_CONFIGURE_ELSEWHERE') : '' },
    ] : [
        { value: 'on', label: t('ADDON_ON') },
        { value: 'off', label: t('ADDON_OFF'), detail: t('ADDON_OFF_DETAIL') },
        { value: 'remove', label: t('ADDON_REMOVE'), detail: t('ADDON_REMOVE_DETAIL') },
    ];
    const onPick = (value) => {
        const { addon } = picked;
        if (value === 'on' || value === 'off') setAddonDisabled(addon.transportUrl, value === 'off');
        else if (value === 'install') install(addon);
        else if (value === 'remove') setRemoving(addon);
    };

    return (
        <div className={page.page}>
            <div className={page.scroll} data-nav-scroll={'y'} data-nav-scroll-margin={'10'}>
                <div className={page.header}><h1 className={page.title}>{t('ADDONS')}</h1></div>
                <div className={styles.columns}>
                    <div className={styles.column}>
                        <h2 className={styles.heading}>{t('ADDONS_INSTALLED')}</h2>
                        <div className={styles.rows} data-nav={'addons-installed'} data-nav-autofocus={''}>
                            {installed.map((addon) => {
                                const system = Boolean(addon.flags && addon.flags.protected);
                                const isOff = off.indexOf(addon.transportUrl) !== -1;
                                return (
                                    <AddonRow
                                        key={addon.transportUrl}
                                        addon={addon}
                                        dim={isOff}
                                        failing={!isOff && failing.includes(addon.transportUrl)}
                                        value={system ? t('ADDON_SYSTEM') : isOff ? t('ADDON_OFF') : t('ADDON_ON')}
                                        onClick={system ? undefined : () => setPicked({ addon })}
                                    />
                                );
                            })}
                            <div className={styles.row} data-nav-item={''} data-nav-key={'add'} onClick={() => setAdding(true)}><span className={styles.name}>{t('ADDON_INSTALL_LINK')}</span></div>
                        </div>
                    </div>
                    <div className={styles.column}>
                        <h2 className={styles.heading}>{t('ADDONS_DISCOVER')}</h2>
                        <div className={styles.rows} data-nav={'addons-discover'}>
                            {others.slice(0, count).map((addon) => (
                                <AddonRow key={addon.transportUrl} addon={addon} value={t('EXT_INSTALL')} onClick={() => setPicked({ install: true, addon })} />
                            ))}
                            {others.length > count ? <div className={styles.row} data-nav-item={''} data-nav-key={'more'} onClick={() => setCount(count + PAGE)}><span className={styles.name}>{t('ADDONS_MORE')}</span></div> : null}
                        </div>
                        {others.length === 0 ? <div className={styles.message}>{content && content.type === 'Err' ? t('ADDONS_FAILED') : t('ADDONS_LOADING')}</div> : null}
                    </div>
                </div>
            </div>
            <Picker
                open={active && picked !== null}
                title={picked ? picked.addon.manifest.name : ''}
                options={options}
                selected={!picked || picked.install ? null : isAddonDisabled(picked.addon.transportUrl) ? 'off' : 'on'}
                onSelect={onPick}
                onClose={() => setPicked(null)}
            />
            <Dialog open={active && removing !== null} title={t('ADDON_REMOVE_QUESTION')} confirm={t('ADDON_REMOVE')} cancel={t('CANCEL')} onConfirm={() => { uninstall(removing); setRemoving(null); }} onCancel={() => setRemoving(null)} />
            <TextPrompt open={active && adding} title={t('ADDON_INSTALL_LINK')} hint={t('ADDON_LINK_HINT')} initial={'https://'} error={error} busy={busy} onSubmit={addFrom} onCancel={closeAdding} />
        </div>
    );
};

export default Addons;
