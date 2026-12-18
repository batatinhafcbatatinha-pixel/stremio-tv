import { startTizenServer } from '../src/common/tizenServer';

const originalXHR = window.XMLHttpRequest;
let requests;
let launch;
beforeEach(() => {
    jest.useFakeTimers();
    requests = [];
    window.XMLHttpRequest = class {
        open(method, url) { Object.assign(this, { method, url }); }
        send() { requests.push(this); }
        abort() {}
        complete(status) {
            this.status = status;
            this.response = { values: { serverVersion: 'tv-tizen-0.1.0' } };
            this.onloadend();
        }
    };
    launch = jest.fn();
    window.tizen = {
        ApplicationControl: jest.fn(),
        application: {
            getCurrentApplication: () => ({ appInfo: { packageId: 'StrmTvApp1' } }),
            launchAppControl: launch,
        },
    };
});
afterEach(() => {
    jest.useRealTimers();
    window.XMLHttpRequest = originalXHR;
    delete window.tizen;
});

test('reloads after HTTP readiness and releases the torrent on switching to PC', () => {
    const publish = jest.fn();
    const reload = jest.fn();
    const subscription = startTizenServer(publish, reload);
    expect(launch.mock.calls[0][1]).toBe('StrmTvApp1.StreamingService');
    launch.mock.calls[0][2]();
    requests[0].complete(0);
    expect(reload).not.toHaveBeenCalled();
    jest.advanceTimersByTime(500);
    requests[1].complete(200);
    expect(publish).toHaveBeenCalledWith({ running: true, error: null });
    jest.advanceTimersByTime(20000);
    requests[2].complete(200);
    expect(reload).toHaveBeenCalledTimes(1);
    subscription.cancel();
    jest.advanceTimersByTime(60000);
    expect(requests).toHaveLength(4);
    expect(requests[3]).toMatchObject({ method: 'POST', url: 'http://127.0.0.1:11470/release' });
});

test('reports failed launch and ignores callbacks after cancellation', () => {
    const publish = jest.fn();
    const subscription = startTizenServer(publish, jest.fn());
    launch.mock.calls[0][3](new Error('unavailable'));
    expect(publish).toHaveBeenCalledWith({ running: false, error: 'unavailable' });
    subscription.cancel();
    launch.mock.calls[0][2]();
    jest.advanceTimersByTime(60000);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(0);
});
