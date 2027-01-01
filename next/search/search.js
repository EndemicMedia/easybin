/**
 * Typed item search: offline, no AI. Ignores accents and forgives small typos.
 * In a browser load items.js first. A result can be passed straight to binFor().
 *
 * The names in other languages are in names/<lang>.json and are read only when that
 * language is searched (loadSearchNames), so others do not pay for them.
 *
 * Every word typed must be found in one name of the item. That is deliberate:
 * "solvent bottle" must never fall back to "bottle" and end up in recycling.
 */
(function () {
    const node = typeof module !== 'undefined' && module.exports;
    const LANGUAGES = ['en', 'de', 'it', 'pt'];
    // Languages whose names are loaded on demand.
    const MORE = ['es', 'fr', 'nl', 'sv', 'nb', 'da', 'pl', 'tr', 'uk'];
    const here = node ? null : (typeof document !== 'undefined' && document.currentScript?.src) || '';
    const DANGEROUS = ['hazardous', 'battery', 'electronics'];
    const FILLERS = new Set(('a an the of my il lo la le gli un uno una di del della dei de do da dos das um uma ' +
        'der die ein eine old used alt alte altes alter vecchio vecchia vecchi vecchie velho velha velhos velhas').split(' '));

    const clean = text => text.replace(/['’]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const strip = text => text.normalize('NFD').replace(/\p{M}/gu, '');
    // Letters that are not a base letter with an accent, so that they can be typed without their key.
    const PLAIN = { 'ß': 'ss', 'œ': 'oe', 'æ': 'ae', 'ø': 'o', 'ł': 'l', 'ı': 'i', 'ʼ': "'" };
    const normalize = text => clean(strip(String(text).toLowerCase().replace(/[ßœæøłıʼ]/g, letter => PLAIN[letter])));
    // German typed without umlaut keys: "muell" for "Müll".
    const transliterate = text => normalize(String(text).toLowerCase().normalize('NFC')
        .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue'));

    function words(text, fillers = FILLERS) {
        const all = text.split(' ').filter(Boolean);
        const kept = all.filter(word => !fillers.has(word));
        return kept.length ? kept : all;
    }

    /** Edit distance with swapped neighbours counted once, or max + 1. */
    function distance(a, b, max) {
        if (Math.abs(a.length - b.length) > max) return max + 1;
        let before = [];
        let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
        for (let i = 1; i <= a.length; i++) {
            const row = [i];
            let best = i;
            for (let j = 1; j <= b.length; j++) {
                let cost = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2] + 1);
                row[j] = cost;
                if (cost < best) best = cost;
            }
            if (best > max) return max + 1;
            before = previous;
            previous = row;
        }
        return previous[b.length];
    }

    const allowedTypos = word => (word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0);

    /** How well a typed word matches a word of a name, from 0 to 1. */
    function quality(typed, word, last, fuzzy) {
        if (typed === word) return 1;
        // Plurals and other endings: "cans", "pilas".
        if (typed.length > 3 && Math.abs(typed.length - word.length) === 1 && (typed === `${word}s` || word === `${typed}s`)) return 0.95;
        if (word.startsWith(typed) && typed.length >= (last ? 2 : 3)) return 0.6 + 0.3 * (typed.length / word.length);
        // German compounds: "flasche" in "glasflasche".
        if (typed.length >= 5 && word.includes(typed)) return 0.55;
        const max = fuzzy ? allowedTypos(typed) : 0;
        if (!max) return 0;
        const d = distance(typed, word, max);
        if (d <= max) return 0.7 - 0.1 * d;
        // A typo in a word that is not finished yet.
        if (last && typed.length >= 5 && word.length > typed.length && distance(typed, word.slice(0, typed.length), 1) <= 1) return 0.45;
        return 0;
    }

    /** sources: [language, item => names, filler words] */
    function buildIndex(items, sources) {
        const terms = [];
        const vocabulary = new Set();
        items.forEach((item, order) => {
            for (const [lang, namesOf, fillers] of sources) {
                namesOf(item).forEach((name, position) => {
                    // Turkish is not typed as "oe" for "ö", and reading it so makes words that are not there.
                    for (const form of new Set([normalize(name), lang === 'tr' ? normalize(name) : transliterate(name)])) {
                        const list = words(form, fillers);
                        list.forEach(word => vocabulary.add(word));
                        terms.push({ item, order, lang, name, position, words: list, full: list.join(' '), joined: list.join('') });
                    }
                });
            }
        });
        return { terms, vocabulary: [...vocabulary] };
    }

    function createSearch(items, notes) {
        const own = lang => [lang, item => item.names[lang], FILLERS];
        const base = { index: buildIndex(items, LANGUAGES.map(own)), fillers: FILLERS };
        const more = new Map();
        const byId = new Map(items.map(item => [item.id, item]));
        const namesOf = (item, lang) => (more.has(lang) ? more.get(lang).names(item) : item.names[lang]);

        /**
         * data: a names/<lang>.json. The new language is searched together with English only:
         * German, Italian and Portuguese words would mostly be false friends in it.
         */
        function addNames(lang, data) {
            const fillers = new Set(data.fillers);
            const names = item => (data.items[item.id] ? data.items[item.id].split(';') : item.names.en);
            more.set(lang, { names, fillers, notes: data.notes, index: buildIndex(items, [own('en'), [lang, names, fillers]]) });
        }

        function result(item, lang, matched, score) {
            return {
                id: item.id,
                name: namesOf(item, lang)[0],
                matched,
                category: item.category,
                contaminated: item.contaminated,
                ...(item.dirty ? { dirty: true } : {}),
                itemId: item.id === 'greasy-pizza-box' ? 'pizza-box' : item.id,
                deposit: item.deposit,
                note: item.note ? more.get(lang)?.notes[item.note] || notes[item.note][lang] || notes[item.note].en : null,
                careful: item.note === 'empty', // the answer is only right under this condition
                parts: item.parts.map(id => result(byId.get(id), lang, namesOf(byId.get(id), lang)[0], score)),
                score
            };
        }

        /** The name and note of an item in a loaded language, or null. */
        const wordsOf = (id, lang) => {
            const item = byId.get(id);
            if (!item) return null;
            return { name: (namesOf(item, lang) || item.names.en)[0], note: item.note ? more.get(lang)?.notes[item.note] || notes[item.note][lang] || notes[item.note].en : null };
        };

        /** Best matches first. An empty list means: not known, offer the camera. */
        function search(query, options = {}) {
            const lang = LANGUAGES.includes(options.lang) || more.has(options.lang) ? options.lang : 'en';
            const { index, fillers } = more.get(lang) || base;
            const limit = options.limit || 8;
            const typed = words(normalize(typeof query === 'string' ? query.slice(0, 80) : ''), fillers);
            const joined = typed.join('');
            if (joined.length < 2) return [];

            const full = typed.join(' ');
            // Each typed word is compared once with each known word: table 0 without typos, table 1 with.
            // Table 2 is for a real word in another language than the one chosen: only the same word.
            const tables = [typed.map(() => new Map()), typed.map(() => new Map()), typed.map(() => new Map())];
            const real = typed.map(word => index.vocabulary.includes(word));
            typed.forEach((word, i) => {
                const last = i === typed.length - 1;
                // A real word is not a slip: "Gift" (poison) must not become "Saft" (juice).
                for (const known of index.vocabulary) {
                    const q = quality(word, known, last, !real[i]);
                    if (!q) continue;
                    tables[1][i].set(known, q);
                    if (quality(word, known, last, false)) tables[0][i].set(known, q);
                    // "bones" must not become "boné" (hat), nor "glue" the start of "Glühbirne".
                    if (!real[i] && tables[0][i].has(known)) tables[2][i].set(known, q);
                    else if (q === 1) tables[2][i].set(known, q);
                }
            });

            const best = new Map();
            for (const term of index.terms) {
                const own = term.lang === lang;
                let score = 0;
                if (term.full === full) score = 100;
                else if (term.joined === joined) score = 98;
                else {
                    // Typos are only forgiven in the chosen language and in English.
                    const table = tables[own ? 1 : term.lang === 'en' ? 1 : 2];
                    const used = new Set();
                    let sum = 0;
                    for (let i = 0; i < typed.length; i++) {
                        let top = 0;
                        let at = -1;
                        term.words.forEach((word, w) => {
                            const q = used.has(w) ? 0 : table[i].get(word) || 0;
                            if (q > top) { top = q; at = w; }
                        });
                        if (!top) { sum = 0; break; }
                        used.add(at);
                        sum += top;
                    }
                    if (sum) score = 80 * (sum / typed.length) - 3 * (term.words.length - used.size);
                    // "tetrapac" for "tetra pak".
                    else if (own && !real.every(Boolean) && allowedTypos(joined) && distance(joined, term.joined, allowedTypos(joined)) <= allowedTypos(joined)) score = 45;
                }
                if (!score) continue;
                if (!own) score -= term.lang === 'en' ? 12 : 15;
                if (term.position === 0) score += 1;
                // When in doubt, show the careful answer first.
                if (DANGEROUS.indexOf(term.item.category) !== -1) score += 2;
                const known = best.get(term.item.id);
                if (!known || score > known.score) best.set(term.item.id, { term, score });
            }

            return [...best.values()]
                .sort((a, b) => b.score - a.score || a.term.order - b.term.order)
                .slice(0, limit)
                .map(({ term, score }) => result(term.item, lang, term.name, score));
        }

        return { search, wordsOf, addNames, hasNames: lang => !MORE.includes(lang) || more.has(lang) };
    }

    let shared = null;
    function engine() {
        if (!shared) {
            const data = node ? require('./items.js') : window.EasyBin;
            shared = createSearch(data.ITEMS, data.ITEM_NOTES);
        }
        return shared;
    }

    const hasSearchNames = lang => !MORE.includes(lang) || Boolean(shared?.hasNames(lang));

    /** Reads the names of a language that needs it. Resolves at once for the others. */
    const reading = new Map();
    function loadSearchNames(lang) {
        if (hasSearchNames(lang)) return Promise.resolve();
        if (!reading.has(lang)) {
            const data = node
                ? Promise.resolve().then(() => require(`./names/${lang}.json`))
                : fetch(new URL(`names/${lang}.json`, here || document.baseURI)).then(response => {
                    if (!response.ok) throw new Error(`No names for ${lang}`);
                    return response.json();
                });
            reading.set(lang, data.then(names => engine().addNames(lang, names)).catch(error => {
                reading.delete(lang); // it can be tried again
                throw error;
            }));
        }
        return reading.get(lang);
    }

    function searchItems(query, options) {
        const lang = options?.lang;
        // In Node the file can be read at once.
        if (node && !engine().hasNames(lang)) engine().addNames(lang, require(`./names/${lang}.json`));
        return engine().search(query, options);
    }

    const itemWords = (id, lang) => engine().wordsOf(id, lang);

    const api = { searchItems, itemWords, createSearch, loadSearchNames, hasSearchNames, normalizeSearchText: normalize };
    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, api);
    if (node) module.exports = api;
})();
