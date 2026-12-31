const fs = require('fs');
const os = require('os');
const path = require('path');
const i18n = require('../../next/i18n/i18n.js');
const { check } = require('../../next/i18n/check.js');
const { extract, merge, write } = require('../../next/i18n/extract.js');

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
        expect(i18n.detect(['fr-FR', 'it-CH'])).toBe('it'); // no French catalogue yet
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

describe('extraction', () => {
    const sources = () => {
        const window = {};
        for (const file of ['phone/strings.js', 'station/strings.js']) {
            new Function('window', fs.readFileSync(path.join(NEXT, file), 'utf8'))(window);
        }
        return window.EasyBin;
    };

    test('loses no text of the phone and station screens', () => {
        const { phoneStrings, stationStrings } = sources();
        const words = extract(NEXT);
        ['en', 'de', 'it', 'pt'].forEach((language, index) => {
            const phone = Object.entries(phoneStrings.TEXT).map(([key, entry]) => [`phone.${key}`, entry[index]]);
            const station = Object.entries(stationStrings[language]).map(([key, text]) => [`station.${key}`, text]);
            expect(words[language]).toEqual(Object.fromEntries([...phone, ...station]));
        });
    });

    test('can be repeated with the same result', () => {
        const folder = folderWith({});
        const read = () => fs.readdirSync(folder).sort().map(f => fs.readFileSync(path.join(folder, f), 'utf8'));
        write(NEXT, folder);
        const first = read();
        write(NEXT, folder);
        expect(read()).toEqual(first);
        expect(check(folder).errors).toEqual([]);
    });

    test('keeps plural forms and own keys, and drops the person mark from changed words', () => {
        const old = { ...meta('person'), items: { one: '1', other: '{n}' }, a: 'A', own: 'mine' };
        expect(merge('de', { items: '{n}', a: 'A' }, old)).toEqual(old);
        expect(merge('de', { items: '{n}', a: 'B' }, old)).toEqual({ ...old, ...meta('machine'), a: 'B' });
        expect(merge('de', { a: 'A', b: 'new' }, old)['@meta'].status).toBe('machine');
        expect(merge('de', { a: 'A' })['@meta'].status).toBe('machine');
    });
});
