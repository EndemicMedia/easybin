/* Settings shared by both layouts. Stored in this browser only. */
(function () {
    const KEY = 'easybin-next-settings';
    const { SHIPPED: LANGUAGES } = typeof module !== 'undefined' && module.exports ? require('../i18n/i18n.js') : window.EasyBin.i18n;
    const REGION_BY_LANGUAGE = { en: 'us', de: 'de', it: 'it', pt: 'br' };

    // First guess from the browser locale, for example "pt-BR" or "de".
    function guess(locale = (typeof navigator !== 'undefined' && navigator.language) || 'en') {
        const [lang, country = ''] = locale.toLowerCase().split('-');
        const language = LANGUAGES.includes(lang) ? lang : 'en';
        const packs = (typeof window !== 'undefined' && window.EasyBin?.packs?.ids()) || [];
        const region = [...packs, ...Object.values(REGION_BY_LANGUAGE)].includes(country) ? country : REGION_BY_LANGUAGE[language];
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

    const store = { LANGUAGES, guess, settings, chosen, save };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).store = store;
    if (typeof module !== 'undefined' && module.exports) module.exports = store;
})();
