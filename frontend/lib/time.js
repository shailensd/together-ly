// "2d 4h left", "3h 10m left", or "Deadline passed".
export function formatTimeLeft(deadline, now = Date.now()) {
    const ms = new Date(deadline).getTime() - now;
    if (ms <= 0) return "Deadline passed";
    const minutes = Math.floor(ms / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    if (days > 0) return `${days}d ${hours}h left`;
    if (hours > 0) return `${hours}h ${minutes % 60}m left`;
    return `${minutes}m left`;
}
