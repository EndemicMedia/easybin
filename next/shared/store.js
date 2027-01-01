/* Settings shared by both layouts. Stored in this browser only. */
(function () {
    const KEY = 'easybin-next-settings';
    const { SHIPPED: LANGUAGES } = typeof module !== 'undefined' && module.exports ? require('../i18n/i18n.js') : window.EasyBin.i18n;
    const REGION_BY_LANGUAGE = { en: 'us', de: 'de', it: 'it', pt: 'br' };

    const packIds = () => (typeof window !== 'undefined' && window.EasyBin?.packs?.ids()) || [];

    /**
     * The rules for a country code in small letters: { id, part }. part: they are for one part of
     * the country only ("gb" -> "gb-eng"), so the person must be asked. Null when there are none.
     */
    function packFor(country, ids = packIds()) {
        if (!country) return null;
        if (ids.includes(country)) return { id: country, part: country.includes('-') };
        const id = ids.find(id => id.startsWith(`${country}-`));
        return id ? { id, part: true } : null;
    }

    // First guess from the browser locale, for example "pt-BR" or "de".
    function guess(locale = (typeof navigator !== 'undefined' && navigator.language) || 'en') {
        const [lang, country = ''] = locale.toLowerCase().split('-');
        const language = LANGUAGES.includes(lang) ? lang : 'en';
        const region = packFor(country, [...packIds(), ...Object.values(REGION_BY_LANGUAGE)])?.id || REGION_BY_LANGUAGE[language];
        return { language, region };
    }

    function read() {
        try {
            return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
        } catch (_) {
            return {};
        }
    }

    // {language, region, mode, ...anything a layout saves, such as station setup}
    const settings = () => ({ ...guess(), ...read() });

    /** Whether a person has chosen it, or it is only the first guess. */
    const chosen = key => read()[key] !== undefined;

    function save(changes) {
        try {
            localStorage.setItem(KEY, JSON.stringify({ ...read(), ...changes }));
        } catch (error) {
            console.warn('Could not save settings:', error.message);
        }
        return settings();
    }

    const store = { LANGUAGES, guess, packFor, settings, chosen, save };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).store = store;
    if (typeof module !== 'undefined' && module.exports) module.exports = store;
})();
