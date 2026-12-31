/* Starts the station or the personal app, which arranges itself for a phone or a desktop. */
(async function () {
    const { mode, layouts, packs, store } = window.EasyBin;
    const root = document.getElementById('app');
    const now = mode.current();
    document.documentElement.dataset.mode = now;
    try {
        const countries = await packs.list();
        let { region } = store.settings();
        // A saved country that is no longer there: start from the first guess again.
        if (!countries.some(country => country.id === region)) ({ region } = store.save({ region: store.guess().region }));
        // The station shows every language at once, the personal app one.
        await packs.load(region, now === 'station' ? store.LANGUAGES : [store.settings().language]);
    } catch (error) {
        console.error('EasyBin could not start:', error);
        root.innerHTML = '<p style="padding:24px;font:18px/1.5 system-ui">EasyBin could not load. Check your connection. <button type="button">Try again</button></p>';
        root.querySelector('button').onclick = () => location.reload();
        return;
    }
    layouts[now === 'station' ? 'station' : 'phone'](root);
})();
