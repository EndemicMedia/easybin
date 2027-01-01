/*
 * Words of the app, one catalogue per language (<code>.json next to this file), loaded when
 * first needed. English fills every gap. Plurals follow Intl.PluralRules.
 *
 * Catalogue: { "@meta": { "status": "source" | "machine" | "person" },
 *              "phone.close": "Close",
 *              "phone.items": { "one": "{n} thing", "other": "{n} things" } }
 * The plural form is chosen by the value n.
 */
(function () {
    const FALLBACK = 'en';

    // Every language planned for, by its own name.
    const LANGUAGES = Object.freeze({
        en: 'English', de: 'Deutsch', it: 'Italiano', pt: 'Português', es: 'Español', fr: 'Français',
        nl: 'Nederlands', pl: 'Polski', cs: 'Čeština', sk: 'Slovenčina', hu: 'Magyar', ro: 'Română',
        bg: 'Български', hr: 'Hrvatski', sl: 'Slovenščina', el: 'Ελληνικά', sv: 'Svenska', da: 'Dansk',
        nb: 'Norsk bokmål', fi: 'Suomi', et: 'Eesti', lv: 'Latviešu', lt: 'Lietuvių', uk: 'Українська',
        ru: 'Русский', tr: 'Türkçe', ar: 'العربية', he: 'עברית', ja: '日本語', ko: '한국어',
        'zh-Hans': '简体中文', 'zh-Hant': '繁體中文', hi: 'हिन्दी', id: 'Bahasa Indonesia',
        vi: 'Tiếng Việt', th: 'ไทย'
    });
    const RTL = Object.freeze(['ar', 'he']);

    // Languages that have a catalogue file. Add the code together with the file.
    const SHIPPED = Object.freeze(['en', 'de', 'it', 'pt', 'es', 'fr', 'nl', 'sv', 'nb', 'da', 'pl', 'tr', 'uk']);

    const ALIASES = { no: 'nb', nn: 'nb', iw: 'he', in: 'id' };

    /** 'pt-BR' -> 'pt', 'zh-TW' -> 'zh-Hant'. null when the language is not planned for. */
    function match(tag) {
        const [first, ...rest] = String(tag || '').split(/[-_]/).map(part => part.toLowerCase());
        const base = ALIASES[first] || first;
        if (base === 'zh') {
            const traditional = rest.includes('hant') || (!rest.includes('hans') && rest.some(p => ['tw', 'hk', 'mo'].includes(p)));
            return traditional ? 'zh-Hant' : 'zh-Hans';
        }
        return Object.prototype.hasOwnProperty.call(LANGUAGES, base) ? base : null;
    }

    /** The first of the browser's languages that has a catalogue, else English. */
    const detect = (preferred = [], available = SHIPPED) =>
        preferred.map(match).find(code => available.includes(code)) || FALLBACK;

    const dir = language => (RTL.includes(match(language)) ? 'rtl' : 'ltr');

    // The catalogues lie next to this script, wherever the page is.
    const here = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : null;

    async function fetchCatalogue(language) {
        const response = await fetch(here ? new URL(`${language}.json`, here) : `i18n/${language}.json`);
        if (!response.ok) throw new Error(`No catalogue for ${language}: ${response.status}`);
        return response.json();
    }

    function create({ loader = fetchCatalogue } = {}) {
        const catalogues = new Map();
        const loading = new Map();
        const rules = new Map();
        let current = FALLBACK;
        let wanted = FALLBACK;

        function loadOne(language) {
            if (!loading.has(language)) {
                loading.set(language, Promise.resolve()
                    .then(() => loader(language))
                    .then(catalogue => { catalogues.set(language, catalogue); return true; })
                    .catch(error => {
                        loading.delete(language); // try again next time, e.g. once online
                        console.warn(`Words for "${language}" are not available:`, error.message);
                        return false;
                    }));
            }
            return loading.get(language);
        }

        /** Resolves to true when the language itself arrived. Never rejects. */
        async function load(language) {
            const code = match(language) || FALLBACK;
            const [, own] = await Promise.all([loadOne(FALLBACK), loadOne(code)]);
            return own;
        }

        /** Loads and switches. The last call wins, however the files arrive. */
        async function use(language) {
            const code = match(language) || FALLBACK;
            wanted = code;
            const loaded = await load(code);
            if (wanted === code) current = code;
            return loaded;
        }

        function category(language, n) {
            if (!rules.has(language)) rules.set(language, new Intl.PluralRules(language));
            return rules.get(language).select(n);
        }

        function pick(language, key, values) {
            const catalogue = catalogues.get(language);
            if (!catalogue || key === '@meta' || !Object.prototype.hasOwnProperty.call(catalogue, key)) return null;
            const entry = catalogue[key];
            if (typeof entry === 'string') return entry || null;
            const form = values.n === undefined ? 'other' : category(language, Number(values.n));
            return (entry && (entry[form] || entry.other)) || null;
        }

        /** The words for a key; the key itself when even English lacks it. */
        function t(key, values = {}, language = current) {
            const code = match(language) || FALLBACK;
            let source = code;
            let text = pick(code, key, values);
            if (text === null) {
                source = FALLBACK; // plural forms follow the language of the words shown
                text = pick(FALLBACK, key, values);
            }
            if (text === null) return key;
            return text.replace(/\{(\w+)\}/g, (placeholder, name) => {
                const value = values[name];
                if (value === undefined) return placeholder;
                return typeof value === 'number' ? new Intl.NumberFormat(source).format(value) : String(value);
            });
        }

        /** 'source' | 'machine' (machine translated) | 'person' (checked by a person) | null before loading. */
        const status = (language = current) => catalogues.get(match(language))?.['@meta']?.status || null;

        /** Sets lang and dir, by default on the page. */
        function apply(element = document.documentElement, language = current) {
            element.lang = language;
            element.dir = dir(language);
        }

        return { load, use, t, status, apply, language: () => current };
    }

    const shared = create();

    /** Country name in the given language. Only parts of a country ("gb-eng") need a catalogue entry. */
    function countryName(country, language) {
        const key = `country.${country}`;
        const part = String(country).includes('-') ? shared.t(key, {}, language) : key;
        if (part !== key) return part;
        const code = String(country).slice(0, 2).toUpperCase();
        try {
            return new Intl.DisplayNames([language, FALLBACK], { type: 'region' }).of(code);
        } catch (_) {
            return code;
        }
    }

    const api = { ...shared, create, match, detect, dir, countryName, LANGUAGES, RTL, SHIPPED, FALLBACK };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).i18n = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
