// A screen that throws shows a message with Back instead of leaving the
// whole app blank. The error is logged for the TV's remote inspector.
import React from 'react';
import Button from './Button';
import { t } from '../common/i18n';
import styles from './ErrorBoundary.less';

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error('Screen failed:', error, info && info.componentStack);
    }

    componentDidUpdate(previous) {
        // Another screen (or the same one again): try again.
        if (this.state.error !== null && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
    }

    render() {
        if (this.state.error === null) return this.props.children;
        return (
            <div className={styles.failed}>
                <div className={styles.title}>{t('SCREEN_ERROR')}</div>
                <div className={styles.message}>{String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)}</div>
                <div data-nav={'screen-error'} data-nav-autofocus={''}>
                    <Button label={t('BACK')} isDefault={true} onClick={() => window.history.back()} />
                </div>
            </div>
        );
    }
}

export default ErrorBoundary;
