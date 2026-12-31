/*
 * Which experience this is: phone, desktop (the phone app arranged for a wide window) or
 * station (hands-free kiosk).
 */
(function () {
    const WIDE = '(min-width: 1000px) and (min-height: 600px) and (hover: hover) and (pointer: fine)';
    const SAVED = ['phone', 'desktop', 'station'];

    /** The address wins, then the saved choice, then the kind of window. */
    function choose({ query = '', saved, wide = false } = {}) {
        const params = new URLSearchParams(query);
        if (params.get('setup') === '1') return 'station'; // the operator screen
        for (const mode of [params.get('mode'), saved]) if (SAVED.includes(mode)) return mode;
        return wide ? 'desktop' : 'phone';
    }

    const saved = () => {
        const { mode } = window.EasyBin.store.settings();
        return SAVED.includes(mode) ? mode : 'auto';
    };

    const current = () => choose({ query: location.search, saved: saved(), wide: window.matchMedia(WIDE).matches });

    /** Saves the choice; the address must not overrule it afterwards. */
    function select(mode) {
        const station = current() === 'station';
        window.EasyBin.store.save({ mode });
        // The station is another app: load the page anew to enter or leave it.
        if (mode === 'station' || station) location.replace(location.pathname);
        else history.replaceState(null, '', location.pathname);
    }

    function watch(listener) {
        const media = window.matchMedia(WIDE);
        media.addEventListener('change', listener);
        return () => media.removeEventListener('change', listener);
    }

    const api = { choose, saved, current, select, watch };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).mode = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
