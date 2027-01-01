/**
 * Which bin an item goes into, per country, read from data files.
 *
 * next/data/countries/<id>.json   one country: bins, routes, sources (format: tools/validate-packs.js)
 * next/data/phrases/<lang>.json   the wording the packs refer to by key
 * next/data/countries.json        what exists, for the country picker
 *
 * Await load(id) once; binFor, binsFor and dirtCheck are then synchronous.
 * The model only says what a thing is; these files decide the bin. National guidance, towns can differ.
 */
(function () {
    const node = typeof module !== 'undefined' && module.exports;

    const CATEGORIES = Object.freeze(['paper', 'cardboard', 'glass', 'plastic', 'wrapper', 'metal', 'carton', 'organic',
        'battery', 'electronics', 'hazardous', 'textile', 'residual', 'unknown']);
    // These never go into a household bin unless a pack says so with a confirmed official source.
    const DANGEROUS = Object.freeze(['battery', 'electronics', 'hazardous']);
    // Wrappers are left out: crumbs in a snack bag do not change where it goes.
    const SOILABLE = Object.freeze(['paper', 'cardboard', 'glass', 'plastic', 'metal', 'carton', 'textile']);

    // What the model can add to a category: "drink-bottle" for packs that collect those apart (see `kinds`);
    // the other two can still hold something dangerous, so they are hazardous waste until a person says they are empty.
    // Where even an empty spray can is hazardous waste, the pack names its bin under `kinds` too and nobody is asked.
    const KINDS = Object.freeze(['drink-bottle', 'cleaner', 'aerosol']);
    const CAREFUL_KINDS = Object.freeze(['cleaner', 'aerosol']);

    // A bin's steps are written for everything that goes into it. These fit only some of it; the others fit all.
    const PACKAGING = ['glass', 'plastic', 'metal', 'carton', 'wrapper'];
    const STEP_FITS = Object.freeze({
        'step.flatten': ['paper', 'cardboard', 'carton'],
        'step.empty': PACKAGING,
        'step.emptyNoWash': PACKAGING,
        'step.rinse': PACKAGING,
        'step.wrapSharp': ['residual', 'glass'],
        'step.tapeTerminals': ['battery', 'electronics'],
        'step.wipeData': ['electronics'],
        'step.keepClosed': ['hazardous']
    });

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

    let known = [];

    /** Countries that have a pack: [{ id, level, checked, localLanguages, timeZones }]. */
    async function list() {
        const entries = await read('countries.json');
        known = entries.map(entry => entry.id);
        return entries.map(entry => ({ ...entry }));
    }

    /** Their ids, once list() has been read. */
    const ids = () => known.slice();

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

    // only: steps that take the place of the bin's own.
    function show(pack, binId, { before = [], after = [], only = [], category } = {}) {
        const bin = binOf(pack, binId);
        const note = bin.note || (has(pack.varies || [], category) ? 'note.town' : null);
        const fitting = only.length ? only : bin.steps.filter(step => !category || !STEP_FITS[step] || has(STEP_FITS[step], category));
        const steps = [...before, ...fitting, ...after];
        if (!steps.length) steps.push(has(DANGEROUS, category) ? 'step.neverHousehold' : 'step.justPutIn');
        const shown = result(`${pack.id}-${bin.id}`, bin.kind, bin.color, bin.concept, steps, note);
        // What is written on the real bin, in the local language.
        if (bin.printed) shown.printed = { ...bin.printed };
        if (!has(PICTOGRAMS, bin.id)) shown.icon = pictogram(pack, bin);
        return shown;
    }

    // Bins named like this have their own pictogram (shared/pieces.js); others get the one of what goes in.
    const PICTOGRAMS = ['paper', 'packaging', 'plastic', 'glass', 'metal', 'organic', 'compost', 'residual', 'trash', 'recycling',
        'battery', 'electronics', 'hazardous', 'textile', 'deposit'];

    function pictogram(pack, bin) {
        const holds = category => own(pack.routes, category) === bin.id;
        if (pack.deposit && pack.deposit.bin === bin.id) return 'deposit';
        if (pack.kinds && pack.kinds['drink-bottle'] === bin.id) return holds('plastic') && holds('glass') ? 'recycling' : 'plastic';
        if (holds('plastic') && (holds('paper') || holds('glass'))) return 'recycling';
        return ['residual', 'organic', 'glass', 'plastic', 'metal', 'paper', 'hazardous', 'electronics', 'battery', 'textile'].find(holds)
            || (holds('cardboard') ? 'paper' : 'packaging');
    }

    // No national rule we can stand behind: say so instead of guessing.
    function ask(pack, category) {
        const dangerous = has(DANGEROUS, category);
        return {
            ...result(`${pack.id}-ask`, dangerous ? 'drop' : 'bin', null, 'bin.ask', [...(dangerous ? ['step.neverHousehold'] : []), 'step.askLocally'], null),
            ask: true, icon: 'unsure'
        };
    }

    /** The pack's own bin for drink bottles: only plastic ones, the others already have their category. */
    const kindRoute = (pack, item) => (item.category === 'plastic' && item.kind === 'drink-bottle' ? own(pack.kinds, item.kind) : undefined);

    const soiledStep = category => (category === 'textile' ? 'step.soiledTextile'
        : category === 'paper' || category === 'cardboard' ? 'step.soiledPaper' : 'step.soiledContainer');

    const isCareful = item => Boolean(item) && has(CAREFUL_KINDS, item.kind)
        && has(CATEGORIES, item.category) && item.category !== 'unknown' && !has(DANGEROUS, item.category);
    /** The pack's own bin for spray cans, empty or not. Nothing else decides about them there, not even "My bins". */
    const aerosolRoute = (pack, item) => (isCareful(item) && item.kind === 'aerosol' ? own(pack.kinds, 'aerosol') : undefined);
    /** A cleaner bottle or spray can that nobody has called empty yet. What is dangerous anyway needs no question. */
    const mayHoldDanger = (pack, item) => isCareful(item) && item.dirty !== false && !aerosolRoute(pack, item);
    const asHazardous = { category: 'hazardous' };

    /** The pack's exception for an exact thing. The user's own bin comes first, except for what is hazardous waste there. */
    function exceptionFor(pack, item, mine) {
        const exception = own(pack.exceptions, item.itemId);
        if (!exception || !allowed(pack, item.category, binOf(pack, exception))) return undefined;
        return mine && exception !== own(pack.routes, 'hazardous') ? undefined : exception;
    }

    /**
     * The bin for a parsed item. item.itemId, when search knows the exact thing ("pizza-box"),
     * selects the pack's exceptions. Order: spray can with its own rule, not yet empty, deposit, exception, dirt, the user's own bin,
     * the pack's bin for this kind, the category's route. Throws when the country is not loaded.
     */
    function binFor(item, id) {
        const pack = loaded(id);
        const category = item && has(CATEGORIES, item.category) ? item.category : 'unknown';
        if (category === 'unknown') return result(`${id}-unknown`, 'bin', 'purple', 'bin.unknown', ['step.unknown'], null);
        const aerosol = aerosolRoute(pack, item);
        if (aerosol) return show(pack, aerosol, { category: 'hazardous' });
        if (mayHoldDanger(pack, item)) return binFor(asHazardous, id);

        // There is no drink deposit on a cleaner bottle or a spray can, whatever the model saw.
        const deposit = item.deposit === true && !has(CAREFUL_KINDS, item.kind) && pack.deposit && has(pack.deposit.categories, category) ? pack.deposit : null;
        // Deposit containers go back to the shop, whatever is left in them.
        if (deposit && deposit.bin) return show(pack, deposit.bin);

        const notesFor = when => (pack.notes || []).filter(note => note.when === when).map(note => note.text);
        const mine = own(overrides(id), category);
        const exception = exceptionFor(pack, item, mine);
        if (exception) return show(pack, exception, { category, only: notesFor(item.itemId) });

        // Only a person's word moves an item here: the model's `contaminated` is a question to ask (see dirtCheck).
        const soiled = item.dirty === true && own(pack.soiled, category);
        if (soiled) return show(pack, soiled, { before: [soiledStep(category)], category });

        const special = !mine && kindRoute(pack, item);
        if (special) return show(pack, special, { after: notesFor(item.kind), category });

        const target = mine || own(pack.routes, category);
        if (!target) return ask(pack, category);
        // The pack's notes are about its own bin, so they do not fit a bin the user chose.
        const after = mine ? [] : notesFor(category);
        if (deposit) after.push(deposit.step);
        return show(pack, target, { after, category });
    }

    /**
     * What an answer rests on: { url, publisher, official } or { url: null } when no source was found.
     * Null when the answer is not the pack's: not sure, ask locally, or the user's own bin.
     */
    function sourceFor(item, id) {
        const pack = loaded(id);
        if (mayHoldDanger(pack, item)) return sourceFor(asHazardous, id);
        const bin = binFor(item, id);
        if (bin.ask || bin.id === `${id}-unknown`) return null;
        const mine = own(overrides(id), item.category);
        const soiled = item.dirty === true && own(pack.soiled, item.category);
        const claim = aerosolRoute(pack, item) ? item.kind
            : pack.deposit && bin.id === `${id}-${pack.deposit.bin}` ? 'deposit'
            : exceptionFor(pack, item, mine) ? item.itemId
                : mine ? null
                    : soiled ? (soiled === own(pack.routes, 'organic') ? 'organic' : 'residual')
                        : kindRoute(pack, item) ? item.kind : item.category;
        if (!claim) return null;
        const proof = own(pack.evidence, claim);
        if (!proof) return { url: null };
        const { url, publisher } = pack.sources.find(source => source.id === proof.source);
        return { url, publisher, official: proof.kind === 'official' };
    }

    /** { level, checked } of a loaded country, for a line about how far its rules can be trusted. */
    const about = id => (({ level, checked }) => ({ level, checked }))(loaded(id));

    /** Whether bottles and cans go back to the shop there. */
    const returnsDeposit = id => Boolean(loaded(id).deposit && loaded(id).deposit.bin);

    /**
     * When the model saw dirt that would change the bin: the question for the user, and the same
     * as advice for a screen that does not ask. Null when there is nothing to ask.
     * For a cleaner bottle or spray can it asks whether it is empty, and the bin shown until then is
     * the one for hazardous waste. No question where the pack has a bin for spray cans, empty or not. Either way the answer is stored as item.dirty: false for "yes".
     */
    function dirtCheck(item, id) {
        const pack = loaded(id);
        if (aerosolRoute(pack, item)) return null;
        if (mayHoldDanger(pack, item)) {
            if (item.dirty === true) return null;
            const [only, { name }] = [text('ask.onlyEmpty'), binFor({ ...item, dirty: false }, id)];
            const advice = Object.fromEntries(Object.keys(only).map(language => [language, `${only[language]} ${name[language]}.`]));
            return { question: text('ask.empty'), advice };
        }
        if (item?.contaminated !== true || typeof item.dirty === 'boolean') return null;
        const soiled = own(pack.soiled, item.category);
        if (!soiled || binFor({ ...item, dirty: true }, id).id === binFor(item, id).id) return null;
        const kind = has(['paper', 'cardboard', 'textile'], item.category) ? 'Fibre' : 'Container';
        const [only, name] = [text(`ask.only${kind}`), text(binOf(pack, soiled).concept)];
        const advice = Object.fromEntries(Object.keys(only).map(language => [language, `${only[language]} ${name[language]}.`]));
        return { question: text(`ask.clean${kind}`), advice };
    }

    /** Every physical bin and drop-off point of a country, household bins first. */
    function binsFor(id) {
        const pack = loaded(id);
        return pack.bins.map(bin => show(pack, bin.id))
            .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'bin' ? -1 : 1));
    }

    const api = { load, list, ids, binFor, binsFor, dirtCheck, sourceFor, about, returnsDeposit, setOverride, overrides, phraseKeys,
        CATEGORIES, DANGEROUS, KINDS, SOILABLE, PALETTE, NEUTRAL, ID };
    if (typeof window !== 'undefined') {
        Object.assign(window.EasyBin = window.EasyBin || {}, { packs: api, CATEGORIES, binFor, binsFor, dirtCheck });
    }
    if (node) module.exports = api;
})();
