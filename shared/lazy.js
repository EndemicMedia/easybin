/*
 * Loads the scripts a page does not need right away: the files of one layout (main.js)
 * and the country borders, which only "Use my location" needs.
 */
(function () {
    const EasyBin = (window.EasyBin = window.EasyBin || {});
    const loading = new Map();

    function script(src) {
        if (!loading.has(src)) {
            loading.set(src, new Promise((resolve, reject) => {
                const element = document.createElement('script');
                element.src = src;
                element.async = false; // run in the order asked for
                element.onload = () => resolve();
                element.onerror = () => {
                    loading.delete(src); // it can be tried again
                    element.remove();
                    reject(new Error(`Could not load ${src}`));
                };
                document.head.append(element);
            }));
        }
        return loading.get(src);
    }

    const load = files => Promise.all(files.map(script));
    const borders = () => script('core/geo.js');

    // Until core/geo.js is read, countryAt answers with a promise. Callers use await.
    const countryAt = (lat, lon) => (EasyBin.countryAt !== countryAt
        ? EasyBin.countryAt(lat, lon)
        : borders().then(() => EasyBin.countryAt(lat, lon)));

    // Asking for the position is the sign that the borders are needed. They are there before
    // the position is handed on, so a caller can look it up at once.
    const { geolocation } = navigator;
    if (geolocation) {
        const ask = geolocation.getCurrentPosition.bind(geolocation);
        geolocation.getCurrentPosition = (found, failed, options) => {
            const ready = borders();
            ready.catch(() => {}); // handled when the position arrives
            ask(position => ready.then(() => found(position), () => failed?.({ code: 2 })), failed, options);
        };
    }

    Object.assign(EasyBin, { load, countryAt });
})();
