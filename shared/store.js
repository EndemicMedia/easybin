/* Settings shared by both layouts. Stored in this browser only. */
(function () {
    const KEY = 'easybin-next-settings';
    const { SHIPPED: LANGUAGES, match } = typeof module !== 'undefined' && module.exports ? require('../i18n/i18n.js') : window.EasyBin.i18n;
    // Some languages say too little about the country to pick one: see unsure().
    const REGION_BY_LANGUAGE = { en: 'us', de: 'de', it: 'it', pt: 'br', es: 'us', fr: 'fr', nl: 'nl',
        sv: 'se', nb: 'no', da: 'dk', pl: 'us', tr: 'us', uk: 'us' };
    const ASKS = ['es', 'pl', 'tr', 'uk'];
    // Countries the language tag can name that no language above stands for.
    const NAMED_REGIONS = ['es', 'co', 'be'];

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
    const deviceLocale = () => (typeof navigator !== 'undefined' && navigator.language) || 'en';

    function fromLocale(locale) {
        const [lang, country = ''] = locale.toLowerCase().split('-');
        const known = match(lang); // "no" and "nn" are read as "nb"
        const language = LANGUAGES.includes(known) ? known : 'en';
        const named = packFor(country, [...packIds(), ...NAMED_REGIONS, ...Object.values(REGION_BY_LANGUAGE)])?.id;
        return { language, region: named || REGION_BY_LANGUAGE[language], named: Boolean(named) };
    }

    function guess(locale = deviceLocale()) {
        const { language, region } = fromLocale(locale);
        return { language, region };
    }

    /** True when the locale does not tell the country and the first guess says nothing: ask. */
    function unsure(locale = deviceLocale()) {
        const { language, named } = fromLocale(locale);
        return ASKS.includes(language) && !named;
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

    const store = { LANGUAGES, guess, unsure, packFor, settings, chosen, save };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).store = store;
    if (typeof module !== 'undefined' && module.exports) module.exports = store;
})();
