/**
 * Free scans per day, counted in this browser. Clearing the browser data or
 * using another device starts a new count; that is accepted.
 */
(function () {
    const STORAGE_KEY = 'easybin-daily-scans';

    // The user's own calendar day, so the count restarts at their midnight.
    const dayOf = date => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

    function used(now = new Date()) {
        try {
            const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            return stored.day === dayOf(now) && stored.used > 0 ? stored.used : 0;
        } catch (_) {
            return 0;
        }
    }

    const reached = (limit, now = new Date()) => used(now) >= limit;

    /** Call once for every picture the AI has interpreted. */
    function record(now = new Date()) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ day: dayOf(now), used: used(now) + 1 }));
        } catch (error) {
            console.warn('Could not save the scan count:', error.message);
        }
    }

    const resetsAt = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();

    const api = { used, reached, record, resetsAt };
    if (typeof window !== 'undefined') window.DailyLimit = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
