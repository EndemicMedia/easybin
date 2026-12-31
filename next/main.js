/* Picks the layout: ?mode=phone|station (or ?setup=1) wins, then the saved setting, else phone. */
(function () {
    const query = new URLSearchParams(location.search);
    // ?setup=1 is the station's operator screen.
    const requested = query.get('mode') || (query.get('setup') ? 'station' : window.EasyBin.store.settings().mode);
    const mode = requested === 'station' ? 'station' : 'phone';
    document.documentElement.dataset.mode = mode;
    // The browser and status bars match the dark camera screen; the station keeps its light one.
    if (mode === 'phone') document.querySelector('meta[name="theme-color"]').content = '#0b0d0f';
    window.EasyBin.layouts[mode](document.getElementById('app'));
})();
