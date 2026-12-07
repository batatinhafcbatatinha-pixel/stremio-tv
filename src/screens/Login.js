// Sign in. On a TV the easy way is a code: the core asks the API for one,
// the person opens the link on a phone (or scans the QR) and the app picks
// the key up by asking every few seconds. Email and password stay possible.
import React, { useEffect, useRef, useState } from 'react';
import useModelState from '../core/useModelState';
import { core } from '../core/core';
import Button from '../components/Button';
import { t } from '../common/i18n';
import styles from './Login.less';

const LINK_LOAD = { action: 'Load', args: { model: 'Link' } };
const POLL = 3000;

const Login = ({ onDone }) => {
    const link = useModelState({ model: 'auth_link', action: LINK_LOAD });
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [withEmail, setWithEmail] = useState(false);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const usedKey = useRef(null);

    const code = link?.code?.type === 'Ready' ? link.code.content : null;
    const data = link?.data?.type === 'Ready' ? link.data.content : null;

    // Ask for the key until the code is used on the other device.
    useEffect(() => {
        if (code === null) return undefined;
        const timer = setInterval(() => core.dispatch({ action: 'Link', args: { action: 'ReadData' } }, 'auth_link'), POLL);
        return () => clearInterval(timer);
    }, [code && code.code]);

    useEffect(() => {
        if (data && data.authKey && usedKey.current !== data.authKey) {
            usedKey.current = data.authKey;
            setBusy(true);
            core.dispatch({ action: 'Ctx', args: { action: 'Authenticate', args: { type: 'LoginWithToken', token: data.authKey } } });
        }
    }, [data]);

    useEffect(() => core.onEvent((name, args) => {
        if (name === 'UserAuthenticated') onDone();
        if (name === 'Error' && args && args.source && args.source.event === 'UserAuthenticated') {
            setBusy(false);
            setError(args.error && args.error.message ? args.error.message : t('LOGIN_FAILED'));
        }
    }), [onDone]);

    const signIn = () => {
        if (email.length === 0 || password.length === 0) return;
        setError(null);
        setBusy(true);
        core.dispatch({ action: 'Ctx', args: { action: 'Authenticate', args: { type: 'Login', email, password } } });
    };
    const onKeyDown = (next) => (event) => {
        if (event.keyCode !== 13 && event.keyCode !== 65376) return;
        event.preventDefault();
        event.target.blur();
        if (next) next();
    };

    // The API gives the QR as an image address (older ones as base64 PNG).
    const qr = code && code.qrcode ? (/^(https?:|data:)/.test(code.qrcode) ? code.qrcode : `data:image/png;base64,${code.qrcode}`) : null;
    return (
        <div className={styles.login}>
            <h1 className={styles.title}>{t('LOGIN_TITLE')}</h1>
            <div className={styles.columns}>
                <div className={styles.code}>
                    <div className={styles.step}>{t('LOGIN_CODE_STEP')}</div>
                    <div className={styles.link}>{code ? code.link.replace(/^https?:\/\//, '').replace(/\/[^/]*$/, '') : 'link.stremio.com'}</div>
                    <div className={styles.step}>{t('LOGIN_CODE_ENTER')}</div>
                    <div className={styles.letters}>{code ? code.code : '······'}</div>
                </div>
                {
                    qr ?
                        <div className={styles.qrBox}>
                            <img className={styles.qr} src={qr} alt={''} />
                            <div className={styles.step}>{t('LOGIN_QR')}</div>
                        </div>
                        :
                        null
                }
            </div>
            {
                withEmail ?
                    <div className={styles.form} data-nav={'login-form'} data-nav-autofocus={''}>
                        <input className={styles.input} data-nav-item={''} data-nav-default={''} type={'email'} placeholder={t('EMAIL')} value={email} autoComplete={'off'} onChange={(event) => setEmail(event.target.value)} onKeyDown={onKeyDown(null)} />
                        <input className={styles.input} data-nav-item={''} type={'password'} placeholder={t('PASSWORD')} value={password} onChange={(event) => setPassword(event.target.value)} onKeyDown={onKeyDown(signIn)} />
                        <Button label={t('SIGN_IN')} onClick={signIn} disabled={busy || email.length === 0 || password.length === 0} />
                    </div>
                    :
                    null
            }
            {error ? <div className={styles.error}>{error}</div> : null}
            <div className={styles.actions} data-nav={'login-actions'} data-nav-autofocus={withEmail ? undefined : ''}>
                {withEmail ? null : <Button label={t('LOGIN_EMAIL')} isDefault={true} onClick={() => setWithEmail(true)} />}
                <Button label={t('NOT_NOW')} onClick={() => window.history.back()} />
            </div>
        </div>
    );
};

export default Login;
