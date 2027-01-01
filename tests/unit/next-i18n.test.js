const fs = require('fs');
const os = require('os');
const path = require('path');
const i18n = require('../../next/i18n/i18n.js');
const { check } = require('../../next/i18n/check.js');

const FOLDER = path.join(__dirname, '../../next/i18n');
const NEXT = path.join(__dirname, '../../next');

const meta = status => ({ '@meta': { status } });
const engine = catalogues => {
    const loader = jest.fn(async language => {
        if (!catalogues[language]) throw new Error('offline');
        return catalogues[language];
    });
    return { loader, words: i18n.create({ loader }) };
};

const folders = [];
function folderWith(files) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-'));
    folders.push(folder);
    for (const [name, content] of Object.entries(files)) {
        fs.writeFileSync(path.join(folder, `${name}.json`), typeof content === 'string' ? content : JSON.stringify(content));
    }
    return folder;
}
afterAll(() => folders.forEach(folder => fs.rmSync(folder, { recursive: true, force: true })));
afterEach(() => jest.restoreAllMocks());

const EN = {
    ...meta('source'),
    close: 'Close',
    hello: 'Hello {name}',
    scans: { one: '{n} scan left', other: '{n} scans left' }
};

describe('engine', () => {
    test('loads on demand, once, together with English', async () => {
        const { words, loader } = engine({ en: EN, de: { ...meta('machine'), close: 'Schließen' } });
        expect(loader).not.toHaveBeenCalled();
        await words.use('de-AT');
        await words.load('de');
        expect(loader.mock.calls.map(call => call[0]).sort()).toEqual(['de', 'en']);
        expect(words.language()).toBe('de');
        expect(words.t('close')).toBe('Schließen');
        expect(words.t('close', {}, 'en')).toBe('Close');
    });

    test('falls back to English per key, then to the key', async () => {
        const { words } = engine({ en: EN, de: { ...meta('machine'), close: '' } });
        await words.use('de');
        expect(words.t('close')).toBe('Close');
        expect(words.t('hello', { name: 'Ada' })).toBe('Hello Ada');
        expect(words.t('nothing.here')).toBe('nothing.here');
        expect(words.t('toString')).toBe('toString');
        expect(words.t('@meta')).toBe('@meta');
    });

    test('keeps working when a catalogue cannot be loaded, and tries again', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const catalogues = { en: EN };
        const { words } = engine(catalogues);
        await expect(words.use('fr')).resolves.toBe(false);
        expect(words.t('close')).toBe('Close');
        catalogues.fr = { ...meta('machine'), close: 'Fermer' };
        await expect(words.use('fr')).resolves.toBe(true);
        expect(words.t('close')).toBe('Fermer');
    });

    test('the last chosen language wins, however the files arrive', async () => {
        let release;
        const slow = new Promise(resolve => { release = resolve; });
        const words = i18n.create({ loader: language => (language === 'de' ? slow : Promise.resolve(EN)) });
        const first = words.use('de');
        await words.use('it');
        release(EN);
        await first;
        expect(words.language()).toBe('it');
    });

    test('leaves a placeholder without a value visible and formats numbers', async () => {
        const { words } = engine({ en: EN, de: { ...meta('machine'), hello: '{name} Punkte' } });
        await words.use('de');
        expect(words.t('hello')).toBe('{name} Punkte');
        expect(words.t('hello', { name: 1234.5 })).toBe('1.234,5 Punkte');
    });

    test.each([
        ['pl', { one: 'O', few: 'F', many: 'M', other: 'X' }, { 1: 'O', 2: 'F', 5: 'M', 22: 'F', 25: 'M', 1.5: 'X' }],
        ['ar', { zero: 'Z', one: 'O', two: 'T', few: 'F', many: 'M', other: 'X' }, { 0: 'Z', 1: 'O', 2: 'T', 3: 'F', 11: 'M', 100: 'X' }],
        ['ru', { one: 'O', few: 'F', many: 'M', other: 'X' }, { 21: 'O', 23: 'F', 11: 'M' }]
    ])('plural forms of %s', async (language, forms, expected) => {
        const { words } = engine({ en: EN, [language]: { ...meta('machine'), scans: forms } });
        await words.use(language);
        for (const [n, text] of Object.entries(expected)) expect(words.t('scans', { n: Number(n) })).toBe(text);
    });

    test('English fallback uses English plural rules', async () => {
        const { words } = engine({ en: EN, ar: meta('machine') });
        await words.use('ar');
        expect(words.t('scans', { n: 2 })).toMatch(/scans left$/);
        expect(words.t('scans', { n: 1 })).toMatch(/scan left$/);
    });

    test('knows the writing direction and sets it on the page', async () => {
        expect(['ar', 'he', 'he-IL', 'iw', 'de', 'ja'].map(i18n.dir)).toEqual(['rtl', 'rtl', 'rtl', 'rtl', 'ltr', 'ltr']);
        const { words } = engine({ en: EN, he: meta('machine') });
        await words.use('he');
        words.apply();
        expect(document.documentElement.dir).toBe('rtl');
        expect(document.documentElement.lang).toBe('he');
        words.apply(document.documentElement, 'en');
        expect(document.documentElement.dir).toBe('ltr');
    });

    test('matches browser language tags', () => {
        expect(['pt-BR', 'no', 'in-ID', 'zh-CN', 'zh-TW', 'zh-Hans-HK', 'zh_Hant', 'xx', '', 'constructor'].map(i18n.match))
            .toEqual(['pt', 'nb', 'id', 'zh-Hans', 'zh-Hant', 'zh-Hans', 'zh-Hant', null, null, null]);
        expect(i18n.detect(['cs-CZ', 'it-CH'])).toBe('it'); // no Czech catalogue yet
        expect(i18n.detect(['fr-BE', 'de'])).toBe('fr');
        expect(i18n.detect([])).toBe('en');
    });

    test('tells machine translation from a check by a person', async () => {
        const { words } = engine({ en: EN, de: meta('person'), it: meta('machine') });
        expect(words.status('de')).toBeNull();
        await Promise.all([words.load('de'), words.load('it')]);
        expect([words.status('de'), words.status('it'), words.status('en')]).toEqual(['person', 'machine', 'source']);
    });

    test('names countries without a catalogue entry', () => {
        expect(i18n.countryName('it', 'de')).toBe('Italien');
        expect(i18n.countryName('gb-sct', 'fr')).toBe('Royaume-Uni');
    });

    test('plans 36 languages', () => {
        expect(Object.keys(i18n.LANGUAGES)).toHaveLength(36);
    });
});

describe('checker', () => {
    const found = (result, type) => result.errors.filter(e => e.type === type).map(e => `${e.language} ${e.key}`);

    test('finds planted errors', () => {
        const result = check(folderWith({
            en: EN,
            de: { ...meta('person'), hello: 'Hallo {nme}', scans: { one: '{n} Scan' }, extra: 'x' },
            it: { ...meta('yes'), close: '  ', hello: 'Ciao {name} {', scans: { one: '{n}', other: '{n}', few: '{n}' } },
            pl: { ...meta('machine'), close: 'Zamknij — teraz', hello: 7, scans: '{n} skanów' },
            pt: '{ "@meta": {"status":"machine"}, "close": "a", "close": "b", "hello": "{name}", "scans": "{n}" }',
            fr: '{ broken',
            xx: meta('machine')
        }));
        expect(found(result, 'missing-key')).toEqual(['de close']);
        expect(found(result, 'extra-key')).toEqual(['de extra']);
        expect(found(result, 'placeholder')).toEqual(['de hello', 'it hello']);
        expect(found(result, 'plural-form-missing')).toEqual(['de scans', 'pl scans', 'pt scans']);
        expect(found(result, 'plural-form-unknown')).toEqual(['it scans']);
        expect(found(result, 'status')).toEqual(['it @meta']);
        expect(found(result, 'empty')).toEqual(['it close']);
        expect(found(result, 'em-dash')).toEqual(['pl close']);
        expect(found(result, 'not-text')).toEqual(['pl hello']);
        expect(found(result, 'repeated-key')).toEqual(['pt close']);
        expect(found(result, 'unreadable')).toEqual(['fr null']);
        expect(found(result, 'unknown-language')).toEqual(['xx null']);
    });

    test('lets {n} go only from a form that stands for a single number', () => {
        const scans = one => ({ ...meta('machine'), close: 'c', hello: '{name}', scans: { one, few: '{n}', many: '{n}', other: '{n}' } });
        const result = check(folderWith({ en: EN, pl: scans('jeden'), ru: scans('один') }));
        // "one" is only 1 in Polish, but also 21 and 31 in Russian.
        expect(found(result, 'placeholder')).toEqual(['ru scans']);
    });

    test('warns about leftover English, wrong script, long buttons and missing plural forms', () => {
        const result = check(folderWith({
            en: { ...meta('source'), close: 'Close', save: 'Save it', count: '{n} left' },
            ru: { ...meta('machine'), close: 'Close', save: 'Сохранить это сейчас же', count: 'Осталось {n}' }
        }));
        expect(result.errors).toEqual([]);
        expect(result.warnings.map(w => `${w.language} ${w.key} ${w.type}`).sort()).toEqual([
            'en count maybe-plural', 'ru close same-as-english', 'ru close script', 'ru count maybe-plural', 'ru save long'
        ]);
    });

    test('does not ask for forms used only for millions', () => {
        const scans = { one: '{n} scansione', other: '{n} scansioni' };
        const result = check(folderWith({ en: EN, it: { ...meta('machine'), close: 'c', hello: '{name}', scans } }));
        expect(result.errors).toEqual([]);
    });

    test('needs English', () => {
        expect(check(folderWith({ de: meta('machine') })).errors.map(e => e.type)).toEqual(['no-english']);
    });
});

describe('the catalogues', () => {
    test('have no errors', () => {
        expect(check(FOLDER).errors).toEqual([]);
    });

    test('are the ones the engine offers', () => {
        const files = fs.readdirSync(FOLDER).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
        expect(files.sort()).toEqual([...i18n.SHIPPED].sort());
    });

    test('work through the engine', async () => {
        const words = i18n.create({ loader: async l => JSON.parse(fs.readFileSync(path.join(FOLDER, `${l}.json`))) });
        await words.use('de');
        expect(words.t('phone.close')).toBe('Schließen');
        expect(words.t('station.title')).toBe('Wo gehört das hin?');
    });
});

describe('the screens and the catalogues', () => {
    const source = file => fs.readFileSync(path.join(NEXT, file), 'utf8');
    const english = Object.keys(JSON.parse(source('i18n/en.json'))).filter(key => key !== '@meta' && !key.startsWith('country.'));
    const screens = { phone: source('phone/app.js') + source('phone/search.js') + source('phone/reminders.js') + source('phone/mybins.js'), station: source('station/app.js') };
    const named = screen => [...screens[screen].matchAll(/\bt\('([\w]+)'/g)].map(found => `${screen}.${found[1]}`)
        .filter(key => !/^phone\.(cat|rated|view)_$/.test(key)); // completed by a code

    test.each(Object.keys(screens))('every word the %s asks for exists', screen => {
        expect(named(screen).length).toBeGreaterThan(30);
        expect(named(screen).filter(key => !english.includes(key))).toEqual([]);
    });

    test('no word is left that nothing uses', () => {
        const everything = Object.values(screens).join('\n') + source('core/figures.js');
        const unused = english.filter(key => {
            if (everything.includes(key.replace(/_.*$/, '_'))) return false; // named in full
            const word = key.replace(/^\w+\./, '');
            const stem = word.replace(/_.*$/, '_').replace(/(Title|Text)$/, '');
            return ![word, stem].some(name => everything.includes(`'${name}`) || everything.includes(`${name}:`) || everything.includes(`${name},`));
        });
        expect(unused).toEqual([]);
    });
});

describe('the machine translations', () => {
    const { checkTranslations, SAFETY, STRICT } = require('../../tools/check-translations.js');
    const real = file => JSON.parse(fs.readFileSync(path.join(NEXT, file), 'utf8'));
    const changed = (file, key, value) => name => (name === file ? { ...real(name), [key]: value } : real(name));
    const types = load => checkTranslations({ load }).errors.map(e => `${e.language} ${e.key} ${e.type}`);

    test('pass the automated check', () => {
        expect(checkTranslations().errors).toEqual([]);
    });

    test('a bad note of the typed search is found', () => {
        const file = 'search/names/fr.json';
        const notes = { ...real(file).notes, mercury: 'Contient du mercure : casse-le.', oil: 'Verse ton huile.' };
        const found = types(name => (name === file ? { ...real(name), notes } : real(name)));
        expect(found).toEqual(expect.arrayContaining(['fr search.mercury safety', 'fr search.oil safety', 'fr search.oil address']));
    });

    test('every safety text has words for every strictly checked language', () => {
        for (const rules of Object.values(SAFETY)) for (const language of STRICT) expect(rules[language].length).toBeGreaterThan(0);
    });

    test.each([
        ['data/phrases/es.json', 'step.neverHousehold', 'Tíralo en un contenedor.', 'es step.neverHousehold safety'],
        ['data/phrases/fr.json', 'ask.onlyEmpty', 'Quand c’est vide :', 'fr ask.onlyEmpty safety'],
        ['data/phrases/nl.json', 'step.keepClosed', 'Houd het gesloten. Giet het in de afvoer.', 'nl step.keepClosed safety'],
        ['data/phrases/nl.json', 'step.empty', 'Empty it completely.', 'nl step.empty english'],
        ['i18n/es.json', 'station.sub', 'Muestre usted un objeto.', 'es station.sub address'],
        ['i18n/es.json', 'station.sub', 'Mostrad vuestro objeto.', 'es station.sub address'],
        ['i18n/fr.json', 'phone.hint', 'Montre ton objet', 'fr phone.hint address'],
        ['i18n/nl.json', 'phone.close', 'Dit venster nu sluiten', 'nl phone.close long-button'],
        ['data/phrases/sv.json', 'step.neverHousehold', 'Lägg den i ett hushållskärl.', 'sv step.neverHousehold safety'],
        ['data/phrases/nb.json', 'step.keepClosed', 'Hold den lukket. Hell det i avløpet.', 'nb step.keepClosed safety'],
        ['data/phrases/da.json', 'ask.onlyEmpty', 'Når den er tom:', 'da ask.onlyEmpty safety'],
        ['data/phrases/pl.json', 'step.doNotCrush', 'Zgnieć: znak kaucji.', 'pl step.doNotCrush safety'],
        ['data/phrases/tr.json', 'step.neverHousehold', 'Evsel çöp kutusuna atın.', 'tr step.neverHousehold safety'],
        ['data/phrases/uk.json', 'step.tapeTerminals', 'Заклейте клеми батарей.', 'uk step.tapeTerminals safety'],
        ['i18n/pl.json', 'station.sub', 'Proszę pokazać Panu rzecz.', 'pl station.sub address'],
        ['i18n/uk.json', 'station.sub', 'Покажи камері твою річ.', 'uk station.sub address'],
        ['i18n/da.json', 'station.sub', 'Vis De ting til kameraet.', 'da station.sub address']
    ])('%s: a bad %s is found', (file, key, value, error) => {
        expect(types(changed(file, key, value))).toContain(error);
    });
});

describe('Nordic languages, Polish, Turkish and Ukrainian', () => {
    const store = require('../../next/shared/store.js');
    const { buildPrompt } = require('../../next/core/prompt.js');

    test.each([
        ['sv-SE', 'sv', 'se', false], ['sv', 'sv', 'se', false], ['nb-NO', 'nb', 'no', false], ['no', 'nb', 'no', false], ['nn-NO', 'nb', 'no', false],
        ['da-DK', 'da', 'dk', false], ['pl-PL', 'pl', 'us', true], ['pl-DE', 'pl', 'de', false], ['tr', 'tr', 'us', true],
        ['tr-DE', 'tr', 'de', false], ['uk-UA', 'uk', 'us', true], ['uk-IT', 'uk', 'it', false]
    ])('%s starts in %s with the rules of %s', (locale, language, region, asked) => {
        expect(store.guess(locale)).toEqual({ language, region });
        expect(store.unsure(locale)).toBe(asked);
    });

    test.each([['sv', 'Swedish'], ['nb', 'Norwegian Bokmål'], ['da', 'Danish'], ['pl', 'Polish'], ['tr', 'Turkish'], ['uk', 'Ukrainian']])(
        'the model answers in %s, with English keys', (language, name) => {
            expect(buildPrompt(language)).toContain(`Write name and why in ${name}. Keep the keys, category and kind in English.`);
        });
});

describe('Spanish, French and Dutch', () => {
    const store = require('../../next/shared/store.js');
    const { buildPrompt } = require('../../next/core/prompt.js');

    test.each([
        ['es-ES', 'es', 'es', false], ['es-CO', 'es', 'co', false], ['es-MX', 'es', 'us', true], ['es', 'es', 'us', true],
        ['es-US', 'es', 'us', false], ['fr', 'fr', 'fr', false], ['fr-BE', 'fr', 'be', false], ['nl', 'nl', 'nl', false],
        ['nl-BE', 'nl', 'be', false], ['de', 'de', 'de', false]
    ])('%s starts in %s with the rules of %s', (locale, language, region, asked) => {
        expect(store.guess(locale)).toEqual({ language, region });
        expect(store.unsure(locale)).toBe(asked);
    });

    test.each([['es', 'Spanish'], ['fr', 'French'], ['nl', 'Dutch']])('the model answers in %s, with English keys', (language, name) => {
        expect(buildPrompt(language)).toContain(`Write name and why in ${name}. Keep the keys, category and kind in English.`);
    });
});
