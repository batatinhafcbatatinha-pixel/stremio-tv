// Runs the installed extensions and keeps this TV's own settings (lists,
// intro marks, filters, extensions, avatar) in step with the account's other
// devices through the local service. Shows the extensions' short notices.
import React, { useEffect, useState } from 'react';
import { extensionHost } from './extensions/host';
import { startDeviceSync } from './deviceSync';
import { companionServiceUrl } from './companion';
import styles from './ExtensionsRuntime.less';

const TOAST_MS = 4500;

const ExtensionsRuntime = ({ account, streamingServerUrl }) => {
    const [toast, setToast] = useState(null);
    const serviceUrl = companionServiceUrl(streamingServerUrl);

    useEffect(() => {
        if (!account || !serviceUrl) return undefined;
        return startDeviceSync({ serviceUrl, account: String(account).toLowerCase() });
    }, [account, serviceUrl]);

    useEffect(() => {
        extensionHost.start();
        const stopToast = extensionHost.provide('ui', {
            toast: (title, message, name) => setToast({ title, message, name, at: Date.now() }),
        });
        return () => {
            stopToast();
            extensionHost.stop();
        };
    }, []);

    useEffect(() => {
        if (toast === null) return undefined;
        const timer = setTimeout(() => setToast(null), TOAST_MS);
        return () => clearTimeout(timer);
    }, [toast]);

    return toast ?
        <div className={styles.toast} role={'status'}>
            <div className={styles.name}>{toast.name}</div>
            {toast.title ? <div className={styles.title}>{toast.title}</div> : null}
            {toast.message ? <div className={styles.message}>{toast.message}</div> : null}
        </div>
        :
        null;
};

export default ExtensionsRuntime;
