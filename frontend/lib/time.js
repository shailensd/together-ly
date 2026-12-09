// Terminal-style countdown: "T-2d 04h", "T-3h 10m", "T-12m", or "deadline passed".
export function formatCountdown(deadline, now = Date.now()) {
    const ms = new Date(deadline).getTime() - now;
    if (ms <= 0) return "deadline passed";
    const minutes = Math.floor(ms / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const pad = (n) => String(n).padStart(2, "0");
    if (days > 0) return `T-${days}d ${pad(hours)}h`;
    if (hours > 0) return `T-${hours}h ${pad(minutes % 60)}m`;
    return `T-${minutes}m`;
}
