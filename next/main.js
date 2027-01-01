/* Starts the station or the personal app, which arranges itself for a phone or a desktop. */
(async function () {
    const { mode, packs, store, i18n, load } = window.EasyBin;
    // What only one of the two layouts needs, in the order it runs. All of it is in sw.js,
    // as are the files phone/app.js reads later (search, "My bins").
    const FILES = {
        phone: [
            '../src/js/impact.js', 'core/history.js', 'core/figures.js', 'shared/share.js',
            'modules/voice.js',
            'modules/collection-reminders.js', 'phone/reminders.js', 'modules/country-from-timezone.js', 'phone/app.js'
        ],
        station: ['search/items.js', 'search/search.js', 'modules/voice.js', 'station/quick.js', 'station/presence.js', 'station/app.js']
    };
    const root = document.getElementById('app');
    const now = mode.current();
    const layout = now === 'station' ? 'station' : 'phone';
    document.documentElement.dataset.mode = now;
    try {
        const countries = await packs.list();
        let { region } = store.settings();
        // A saved country that is no longer there: start from the first guess again.
        if (!countries.some(country => country.id === region)) ({ region } = store.save({ region: undefined }));
        // The station shows every language at once, the personal app one.
        const languages = now === 'station' ? store.LANGUAGES : [store.settings().language];
        const [, , ...words] = await Promise.all([load(FILES[layout]), packs.load(region, languages), ...languages.map(i18n.load)]);
        if (!words.includes(true) && !i18n.status('en')) throw new Error('No words');
    } catch (error) {
        console.error('EasyBin could not start:', error);
        root.innerHTML = '<p class="boot-error">EasyBin could not load. Check your connection. <button type="button">Try again</button></p>';
        root.querySelector('button').onclick = () => location.reload();
        return;
    }
    window.EasyBin.layouts[layout](root);
})();
