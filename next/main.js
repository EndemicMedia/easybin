/* Picks the layout: ?mode=phone|station wins, then the saved setting, else phone. */
(function () {
    const requested = new URLSearchParams(location.search).get('mode') || window.EasyBin.store.settings().mode;
    const mode = requested === 'station' ? 'station' : 'phone';
    document.documentElement.dataset.mode = mode;
    window.EasyBin.layouts[mode](document.getElementById('app'));
})();
