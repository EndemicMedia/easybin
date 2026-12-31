/* Starts the station or the personal app, which arranges itself for a phone or a desktop. */
(function () {
    const { mode, layouts } = window.EasyBin;
    const now = mode.current();
    document.documentElement.dataset.mode = now;
    layouts[now === 'station' ? 'station' : 'phone'](document.getElementById('app'));
})();
