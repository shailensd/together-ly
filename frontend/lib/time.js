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

// What to show next to a squad: "closed" once it has been closed (by the owner or by
// its deadline), otherwise the countdown. A squad closed early has time left on the
// clock, so the countdown alone would be misleading.
export function squadClock(squad, now = Date.now()) {
    return squad.status === "closed" || squad.status === "archived" ? "closed" : formatCountdown(squad.deadline, now);
}

// The browser's datetime-local input wants "YYYY-MM-DDTHH:mm" in local time.
export function toLocalInputValue(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
