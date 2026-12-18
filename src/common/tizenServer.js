import { TV_SERVER_URL } from './serverAddress';

// Launch success only means Tizen accepted the request. Wait for the actual
// HTTP listener before asking the core to reload its streaming settings.
export function startTizenServer(publish, reload) {
    let cancelled = false;
    let timer;
    let request;
    let running = false;
    let attempts = 0;

    function failed(error) {
        if (cancelled) return;
        publish({ running: false, error: error && error.message || 'service' });
        timer = setTimeout(launch, 30000);
    }

    function probe() {
        if (cancelled) return;
        request = new XMLHttpRequest();
        request.open('GET', TV_SERVER_URL + 'settings');
        request.timeout = 1500;
        request.responseType = 'json';
        request.onloadend = () => {
            if (cancelled) return;
            const values = request.response && request.response.values;
            if (request.status === 200 && values && /^tv-tizen-/.test(values.serverVersion)) {
                if (!running) {
                    running = true;
                    publish({ running, error: null });
                    reload();
                }
                timer = setTimeout(probe, 20000);
            } else if (running) {
                running = false;
                publish({ running, error: null });
                launch();
            } else if (++attempts < 15) {
                timer = setTimeout(probe, 500);
            } else failed();
        };
        request.send();
    }

    function launch() {
        attempts = 0;
        try {
            const { application, ApplicationControl } = window.tizen;
            const id = application.getCurrentApplication().appInfo.packageId + '.StreamingService';
            application.launchAppControl(new ApplicationControl('http://tizen.org/appcontrol/operation/service'), id, probe, failed);
        } catch (error) {
            failed(error);
        }
    }

    launch();
    return {
        cancel() {
            cancelled = true;
            clearTimeout(timer);
            if (request) request.abort();
            if (running) {
                const release = new XMLHttpRequest();
                release.open('POST', TV_SERVER_URL + 'release');
                release.send();
            }
        },
    };
}
