// Player times: m:ss, or h:mm:ss from an hour.
export const formatTime = (ms) => {
    if (typeof ms !== 'number' || Number.isNaN(ms) || ms < 0) return '--:--';
    const total = Math.floor(ms / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const pad = (value) => String(value).padStart(2, '0');
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
};
