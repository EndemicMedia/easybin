/**
 * Which bin an item goes into, per country, read from data files.
 *
 * next/data/countries/<id>.json   one country: bins, routes, sources (format: tools/validate-packs.js)
 * next/data/phrases/<lang>.json   the wording the packs refer to by key
 * next/data/countries.json        what exists, for the country picker
 *
 * Await load(id) once; binFor and binsFor are then synchronous and give the same shape as rules.js.
 * In the browser this is window.EasyBin.packs, so it can sit next to rules.js until the switch.
 */
(function () {
    const node = typeof module !== 'undefined' && module.exports;

    const CATEGORIES = Object.freeze(['paper', 'cardboard', 'glass', 'plastic', 'wrapper', 'metal', 'carton', 'organic',
        'battery', 'electronics', 'hazardous', 'textile', 'residual', 'unknown']);
    // These never go into a household bin unless a pack says so with a confirmed official source.
    const DANGEROUS = Object.freeze(['battery', 'electronics', 'hazardous']);
    // Wrappers are left out: crumbs in a snack bag do not change where it goes.
    const SOILABLE = Object.freeze(['paper', 'cardboard', 'glass', 'plastic', 'metal', 'carton', 'textile']);

    // Colour and text colour pairs, all at least 4.5:1.
    const PALETTE = Object.freeze({
        blue: ['#1456A0', '#FFFFFF'],
        green: ['#1B6E2C', '#FFFFFF'],
        yellow: ['#FFD100', '#111111'],
        red: ['#B71C1C', '#FFFFFF'],
        brown: ['#6D4324', '#FFFFFF'],
        grey: ['#4A4F55', '#FFFFFF'],
        black: ['#222222', '#FFFFFF'],
        orange: ['#F28C00', '#111111'],
        purple: ['#5B3F8C', '#FFFFFF'],
        teal: ['#00695C', '#FFFFFF'],
        white: ['#E6E6E6', '#111111']
    });
    // For a bin whose real colour is not known. Results then carry colorKnown: false.
    const NEUTRAL = ['#5C6670', '#FFFFFF'];

    const ID = /^[a-z]{2}(-[a-z]{2,3})?$/;
    const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;
    const DEFAULT_LANGUAGES = ['en', 'de', 'it', 'pt'];
    const STORAGE_KEY = 'easybin-next-bins';

    const has = (list, value) => list.indexOf(value) !== -1;
    const own = (object, key) => (object && typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined);

    // ---- Reading files ----

    // Only known while the script itself runs.
    const scriptUrl = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : null;

    async function readFile(path) {
        if (node) return JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../data', path), 'utf8'));
        const response = await fetch(new URL(`../data/${path}`, scriptUrl || document.baseURI));
        if (!response.ok) throw new Error(`Could not read ${path}: HTTP ${response.status}`);
        return response.json();
    }

    const files = new Map();
    /** Each file is read once; a failed read is forgotten, so it can be tried again. */
    function read(path) {
        if (!files.has(path)) {
            const reading = readFile(path);
            files.set(path, reading);
            reading.catch(() => files.delete(path));
        }
        return files.get(path);
    }

    const packs = {};
    const phrases = {};

    function freeze(value) {
        if (value && typeof value === 'object') Object.values(value).forEach(freeze);
        return Object.freeze(value);
    }

    /** Every phrase key a pack needs. */
    function phraseKeys(pack) {
        return [
            ...pack.bins.flatMap(bin => [bin.concept, ...bin.steps, bin.note]),
            ...(pack.notes || []).map(note => note.text),
            pack.deposit && pack.deposit.step
        ].filter(Boolean);
    }

    /**
     * Loads a country and the wording. Rejects when there is no such pack: another country's
     * rules must never be shown in its place. Can be called again to add languages.
     * @returns {Promise<object>} the pack, read-only
     */
    async function load(id, languages = DEFAULT_LANGUAGES) {
        if (!ID.test(id)) throw new Error(`Not a country id: ${id}`);
        const wanted = [...new Set(['en', ...languages])];
        for (const language of wanted) if (!LANGUAGE.test(language)) throw new Error(`Not a language: ${language}`);
        const [pack, ...texts] = await Promise.all([
            read(`countries/${id}.json`), ...wanted.map(language => read(`phrases/${language}.json`))
        ]);
        if (pack.id !== id) throw new Error(`countries/${id}.json holds "${pack.id}"`);
        const missing = phraseKeys(pack).filter(key => own(texts[0], key) === undefined);
        if (missing.length) throw new Error(`Pack "${id}" needs unknown phrases: ${missing.join(', ')}`);
        wanted.forEach((language, i) => { phrases[language] = texts[i]; });
        packs[id] = freeze(pack);
        return pack;
    }

    /** Countries that have a pack: [{ id, level, checked, localLanguages, timeZones }]. */
    const list = async () => (await read('countries.json')).map(entry => ({ ...entry }));

    function loaded(id) {
        const pack = own(packs, id);
        if (!pack) throw new Error(`Country pack "${id}" is not loaded`);
        return pack;
    }

    // ---- "My bins": the user's own corrections, kept on this device ----

    let unsaved = null; // used when the browser does not let us store anything

    function allOverrides() {
        if (unsaved) return unsaved;
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
        } catch (_) {
            return {};
        }
    }

    const binOf = (pack, binId) => pack.bins.find(bin => bin.id === binId);
    const allowed = (pack, category, bin) => Boolean(bin)
        && (!has(DANGEROUS, category) || bin.kind === 'drop' || own(pack.routes, category) === bin.id);

    /** The user's corrections for a loaded country, without those that no longer fit the pack. */
    function overrides(id) {
        const pack = loaded(id);
        const mine = own(allOverrides(), id);
        if (!mine || typeof mine !== 'object') return {};
        return Object.fromEntries(Object.entries(mine)
            .filter(([category, binId]) => has(CATEGORIES, category) && allowed(pack, category, binOf(pack, binId))));
    }

    /** Sends a category to another bin of the same country, on this device. binId null undoes it. */
    function setOverride(id, category, binId) {
        const pack = loaded(id);
        if (!has(CATEGORIES, category) || category === 'unknown') throw new Error(`Not a category: ${category}`);
        const mine = overrides(id);
        if (binId === null) {
            delete mine[category];
        } else {
            const bin = binOf(pack, binId);
            if (!bin) throw new Error(`"${id}" has no bin "${binId}"`);
            if (!allowed(pack, category, bin)) throw new Error(`${category} must not go into a household bin`);
            mine[category] = binId;
        }
        const all = { ...allOverrides(), [id]: mine };
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
            unsaved = null;
        } catch (error) {
            console.warn('Could not save your bins:', error.message);
            unsaved = all;
        }
        return mine;
    }

    // ---- Answers ----

    const text = key => Object.freeze(Object.fromEntries(Object.keys(phrases)
        .map(language => [language, own(phrases[language], key) || phrases.en[key]])));

    function result(id, kind, color, name, steps, note) {
        const [background, textColor] = own(PALETTE, color) || NEUTRAL;
        return {
            id, name: text(name), color: background, textColor, kind,
            steps: steps.map(text), note: note ? text(note) : null,
            ...(color ? {} : { colorKnown: false })
        };
    }

    function show(pack, binId, { before = [], after = [], category } = {}) {
        const bin = binOf(pack, binId);
        const note = bin.note || (has(pack.varies || [], category) ? 'note.town' : null);
        const shown = result(`${pack.id}-${bin.id}`, bin.kind, bin.color, bin.concept, [...before, ...bin.steps, ...after], note);
        // What is written on the real bin, in the local language.
        if (bin.printed) shown.printed = { ...bin.printed };
        return shown;
    }

    // No national rule we can stand behind: say so instead of guessing.
    function ask(pack, category) {
        return has(DANGEROUS, category)
            ? result(`${pack.id}-ask`, 'drop', null, 'bin.ask', ['step.neverHousehold', 'step.askLocally'], null)
            : result(`${pack.id}-ask`, 'bin', null, 'bin.ask', ['step.askLocally'], null);
    }

    const soiledStep = category => (category === 'textile' ? 'step.soiledTextile'
        : category === 'paper' || category === 'cardboard' ? 'step.soiledPaper' : 'step.soiledContainer');

    /**
     * The bin for a parsed item. item.itemId, when search knows the exact thing ("pizza-box"),
     * selects the pack's exceptions. Throws when the country is not loaded.
     */
    function binFor(item, id) {
        const pack = loaded(id);
        const category = item && has(CATEGORIES, item.category) ? item.category : 'unknown';
        if (category === 'unknown') return result(`${id}-unknown`, 'bin', 'purple', 'bin.unknown', ['step.unknown'], null);

        const deposit = item.deposit === true && pack.deposit && has(pack.deposit.categories, category) ? pack.deposit : null;
        // Deposit containers go back to the shop, whatever is left in them.
        if (deposit && deposit.bin) return show(pack, deposit.bin);

        const mine = own(overrides(id), category);
        const exception = own(pack.exceptions, item.itemId);
        if (!mine && exception && allowed(pack, category, binOf(pack, exception))) return show(pack, exception, { category });

        const soiled = item.contaminated === true && own(pack.soiled, category);
        if (soiled) return show(pack, soiled, { before: [soiledStep(category)] });

        const target = mine || own(pack.routes, category);
        if (!target) return ask(pack, category);
        // The pack's notes are about its own bin, so they do not fit a bin the user chose.
        const after = mine ? [] : (pack.notes || []).filter(note => note.when === category).map(note => note.text);
        if (deposit) after.push(deposit.step);
        return show(pack, target, { after, category });
    }

    /** Every physical bin and drop-off point of a country, household bins first. */
    function binsFor(id) {
        const pack = loaded(id);
        return pack.bins.map(bin => show(pack, bin.id))
            .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'bin' ? -1 : 1));
    }

    const api = { load, list, binFor, binsFor, setOverride, overrides, phraseKeys,
        CATEGORIES, DANGEROUS, SOILABLE, PALETTE, NEUTRAL, ID };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).packs = api;
    if (node) module.exports = api;
})();
