const fs = require('fs');
const path = require('path');
const rules = require('../fixtures/rules-before-packs.js');
const packs = require('../../next/core/packs.js');
const { validatePack, validatePhrases, readPhrases, readPacks, buildIndex, contrast } = require('../../tools/validate-packs.js');
const { convertCountry } = require('../../tools/convert-country.js');

const LANGUAGES = ['en', 'de', 'it', 'pt'];
const phrases = readPhrases();
const all = readPacks();
const clone = value => JSON.parse(JSON.stringify(value));
const check = (pack, options) => validatePack(pack, { phrases, ...options });

let stored;
beforeAll(() => Promise.all(rules.REGIONS.map(id => packs.load(id))));
beforeEach(() => {
    stored = {};
    localStorage.getItem.mockImplementation(key => stored[key] ?? null);
    localStorage.setItem.mockImplementation((key, value) => { stored[key] = value; });
});

/**
 * The only intended difference to the old rules: steps that do not fit the thing in the hand are gone
 * (rinse a newspaper, wrap a crisp bag). When none is left, one sentence says that there is nothing to do.
 */
function withoutMisfits(bin, region, { category, dirty }) {
    const SHARP = 'Wrap anything sharp or broken before you throw it away.';
    const soiled = dirty === true && ['paper', 'cardboard', 'glass', 'plastic', 'metal', 'carton', 'textile'].includes(category);
    // Broken glass still needs wrapping, whatever bin it ends up in.
    const gone = soiled && category !== 'glass' ? [SHARP]
        : region === 'us' && ['paper', 'cardboard'].includes(category) ? ['Empty and rinse it.']
            : category === 'wrapper' ? [SHARP] : [];
    const steps = bin.steps.filter(step => !gone.includes(step.en));
    const nothing = Object.fromEntries(LANGUAGES.map(language => [language, phrases[language]['step.justPutIn']]));
    return { ...bin, steps: steps.length ? steps : [nothing] };
}

describe('the four countries answer as before the packs, without the steps that do not fit', () => {
    // One answer was withdrawn since: no source says where Brazilian households take hazardous waste.
    const withdrawn = (region, category) => region === 'br' && category === 'hazardous';

    // dirty is what a person said; undefined means nobody was asked.
    const cases = rules.REGIONS.flatMap(region => rules.CATEGORIES.flatMap(category => [false, true].flatMap(contaminated =>
        [undefined, false, true].flatMap(dirty => [false, true].map(deposit => [region, category, contaminated, dirty, deposit])))));

    test('covers all 672 combinations', () => {
        expect(cases).toHaveLength(672);
        expect(packs.CATEGORIES).toEqual(rules.CATEGORIES);
    });

    test.each(cases)('%s %s, soiled %s, dirty %s, deposit %s', (region, category, contaminated, dirty, deposit) => {
        const item = { category, contaminated, dirty, deposit };
        const bin = packs.binFor(item, region);
        if (withdrawn(region, category)) {
            expect(bin).toMatchObject({ id: 'br-ask', kind: 'drop', ask: true });
            expect(bin.steps[0].en).toBe('Never put it in a household bin.');
            return;
        }
        // toStrictEqual: no extra field either, and every text in all four languages.
        expect(bin).toStrictEqual(withoutMisfits(rules.binFor(item, region), region, item));
        for (const text of [bin.name, ...bin.steps]) expect(Object.keys(text)).toEqual(LANGUAGES);
        expect(packs.dirtCheck(item, region)).toStrictEqual(rules.dirtCheck(item, region));
    });

    test.each(rules.REGIONS)('%s lists the same bins in the same order', region => {
        expect(packs.binsFor(region)).toStrictEqual(rules.binsFor(region).filter(bin => bin.id !== 'br-hazardous'));
    });

    test('odd items are "not sure", as before', () => {
        for (const item of [null, undefined, {}, { category: 'toString' }, { category: 'plastics' }]) {
            expect(packs.binFor(item, 'de')).toStrictEqual(rules.binFor(item, 'de'));
        }
    });

    test('changing an answer does not change the next one', () => {
        packs.binFor({ category: 'paper' }, 'de').steps.push('x');
        expect(packs.binFor({ category: 'paper' }, 'de')).toStrictEqual(rules.binFor({ category: 'paper' }, 'de'));
    });
});

// https://www.epa.gov/recycle/how-do-i-recycle-common-recyclables, read on 2026-12-31
describe('greasy pizza boxes', () => {
    const box = { category: 'cardboard', itemId: 'pizza-box', contaminated: true };

    test('are recycled in the US, and nobody is asked about the grease', () => {
        for (const dirty of [undefined, true, false]) {
            const bin = packs.binFor({ ...box, dirty }, 'us');
            expect(bin.id).toBe('us-recycling');
            expect(bin.steps.map(step => step.en)).toEqual([expect.stringMatching(/food scraps.*Grease is fine/)]);
        }
        expect(packs.dirtCheck(box, 'us')).toBeNull();
        expect(packs.binFor({ category: 'cardboard', dirty: true }, 'us').id).toBe('us-trash');
    });

    test.each(['de', 'it', 'br'])('in %s only clean ones are', id => {
        expect(packs.dirtCheck(box, id)).not.toBeNull();
        expect(packs.binFor({ ...box, dirty: true }, id).id).toBe(`${id}-residual`);
    });
});

describe('what the screens show next to the bin', () => {
    const ids = Object.keys(all);
    beforeAll(() => Promise.all(ids.map(id => packs.load(id))));

    test('the source, whether it is official, or that there is none', () => {
        expect(packs.sourceFor({ category: 'paper' }, 'fr')).toMatchObject({ official: true, url: expect.stringMatching(/^https:/) });
        expect(packs.sourceFor({ category: 'plastic' }, 'nl').official).toBe(false);
        expect(packs.sourceFor({ category: 'wrapper' }, 'us')).toEqual({ url: null });
        expect(packs.sourceFor({ category: 'plastic', deposit: true }, 'de')).toMatchObject({ official: true, publisher: 'Umweltbundesamt' });
        expect(packs.sourceFor({ category: 'cardboard', itemId: 'pizza-box' }, 'us').publisher).toBe('US EPA');
        expect(packs.sourceFor({ category: 'hazardous' }, 'gb-eng')).toBeNull(); // ask locally
        expect(packs.sourceFor({ category: 'unknown' }, 'fr')).toBeNull();
        packs.setOverride('fr', 'metal', 'gris');
        expect(packs.sourceFor({ category: 'metal' }, 'fr')).toBeNull();
    });

    test('a pictogram for every bin', () => {
        const drawn = fs.readFileSync(path.join(__dirname, '../../next/shared/pieces.js'), 'utf8');
        for (const id of ids) {
            for (const bin of packs.binsFor(id)) expect(drawn).toMatch(new RegExp(`(\\b|ICONS\\.)${bin.icon || bin.id.slice(id.length + 1)}( =|: ')`));
        }
        const icon = (category, id) => packs.binFor({ category }, id).icon;
        expect([icon('plastic', 'fr'), icon('glass', 'es'), icon('battery', 'es'), icon('residual', 'pt'), icon('cardboard', 'no')])
            .toEqual(['recycling', 'glass', 'electronics', 'residual', 'paper']);
    });

    test('where deposits are returned', () => {
        expect(ids.filter(packs.returnsDeposit).sort()).toEqual(['at', 'de', 'dk', 'fi', 'ie', 'kr', 'nl', 'no', 'pt', 'se', 'sg']);
    });
});

describe('files', () => {
    test('phrases are complete in every language', () => {
        expect(validatePhrases(phrases)).toEqual([]);
        expect(Object.keys(phrases)).toEqual(expect.arrayContaining(LANGUAGES));
    });

    test.each(Object.keys(all))('%s is valid', id => {
        expect(all[id].id).toBe(id);
        expect(check(all[id]).errors).toEqual([]);
    });

    test('the index matches the packs', async () => {
        expect(await packs.list()).toEqual(buildIndex(all));
    });
});

describe('loading', () => {
    test('a country that is not there is never replaced by another', async () => {
        await expect(packs.load('zz')).rejects.toThrow();
        expect(() => packs.binFor({ category: 'glass' }, 'zz')).toThrow('not loaded');
        expect(() => packs.binsFor('zz')).toThrow('not loaded');
    });

    test('only country ids and languages reach the file system', async () => {
        for (const id of ['../phrases/en', 'DE', '', undefined, '__proto__']) await expect(packs.load(id)).rejects.toThrow('Not a country id');
        await expect(packs.load('de', ['../x'])).rejects.toThrow('Not a language');
    });

    test('in the browser it fetches next to the script and retries after a failure', async () => {
        const source = fs.readFileSync(path.join(__dirname, '../../next/core/packs.js'), 'utf8');
        const window = {};
        let offline = true;
        const fetch = jest.fn(async url => {
            if (offline) return { ok: false, status: 503 };
            const file = path.join(__dirname, '../..', url.pathname.replace('/app/', '/'));
            return { ok: true, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
        });
        const document = { currentScript: { src: 'https://example.org/app/next/core/packs.js' }, baseURI: 'https://example.org/' };
        new Function('window', 'document', 'fetch', 'module', source)(window, document, fetch, undefined);
        const browser = window.EasyBin.packs;

        await expect(browser.load('de', ['de'])).rejects.toThrow('503');
        offline = false;
        await browser.load('de', ['de']);
        const calls = fetch.mock.calls.map(([url]) => url.href);
        expect(calls).toContain('https://example.org/app/next/data/countries/de.json');
        // Only the languages asked for, and English to fall back on.
        expect(calls.filter(url => url.includes('/it.json'))).toEqual([]);
        expect(browser.binFor({ category: 'glass' }, 'de').name).toEqual({ en: 'Glass container', de: 'Altglascontainer' });

        const before = fetch.mock.calls.length;
        await browser.load('de', ['de']);
        expect(fetch).toHaveBeenCalledTimes(before);
    });
});

describe('my bins', () => {
    test('a correction wins over the pack and can be undone', () => {
        packs.setOverride('it', 'metal', 'glass');
        expect(packs.binFor({ category: 'metal' }, 'it').id).toBe('it-glass');
        expect(packs.binFor({ category: 'metal', dirty: true }, 'it').id).toBe('it-residual');
        expect(packs.binFor({ category: 'metal' }, 'de').id).toBe('de-packaging');
        expect(packs.overrides('it')).toEqual({ metal: 'glass' });
        packs.setOverride('it', 'metal', null);
        expect(packs.binFor({ category: 'metal' }, 'it').id).toBe('it-packaging');
    });

    test('the pack’s note about its own bin is not shown for another bin', () => {
        packs.setOverride('us', 'plastic', 'trash');
        const { steps } = packs.binFor({ category: 'plastic' }, 'us');
        expect(steps).toHaveLength(1);
    });

    test.each(['battery', 'electronics', 'hazardous'])('%s cannot be sent to a household bin, not even by edited storage', category => {
        expect(() => packs.setOverride('de', category, 'residual')).toThrow('household');
        stored['easybin-next-bins'] = JSON.stringify({ de: { [category]: 'residual', paper: 'gone' } });
        expect(packs.binFor({ category }, 'de').id).toBe(`de-${category}`);
        expect(packs.binFor({ category: 'paper' }, 'de').id).toBe('de-paper');
    });

    test('rejects unknown bins and categories, and survives broken storage', () => {
        expect(() => packs.setOverride('de', 'paper', 'nope')).toThrow();
        expect(() => packs.setOverride('de', 'unknown', 'paper')).toThrow();
        for (const text of ['{', 'null', '[]', '{"de":5}']) {
            stored['easybin-next-bins'] = text;
            expect(packs.binFor({ category: 'paper' }, 'de').id).toBe('de-paper');
        }
    });

    test('works for this visit when nothing can be stored', () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        localStorage.setItem.mockImplementation(() => { throw new Error('full'); });
        packs.setOverride('it', 'metal', 'glass');
        expect(packs.binFor({ category: 'metal' }, 'it').id).toBe('it-glass');
        localStorage.setItem.mockImplementation((key, value) => { stored[key] = value; });
        packs.setOverride('it', 'metal', null);
        warn.mockRestore();
    });
});

/** A small country with a source for everything, without the exceptions made for the first four. */
function sample() {
    const routes = { paper: 'paper', glass: 'glass', plastic: 'mixed', metal: 'mixed', residual: 'rest', battery: 'shop', electronics: 'shop' };
    const bin = (id, kind, concept) => ({ id, kind, color: null, concept, steps: ['step.empty'], note: null });
    return {
        id: 'zz', version: 1, level: 'B', checked: '2026-12-31', localLanguages: ['fr'], timeZones: [],
        sources: [{ id: 's1', url: 'https://example.org/a', publisher: 'Example', supports: Object.keys(routes) }],
        bins: [bin('paper', 'bin', 'bin.paper'), bin('glass', 'drop', 'bin.glass'), bin('mixed', 'bin', 'bin.plasticMetal'),
            bin('rest', 'bin', 'bin.residual'), bin('shop', 'drop', 'bin.takeBack')],
        routes,
        evidence: Object.fromEntries(Object.keys(routes).map(category => [category, { source: 's1', kind: 'official', quote: `About ${category}` }]))
    };
}

/** The same with bottles collected apart, as in Switzerland. */
function withBottles(pack) {
    pack.bins.push({ id: 'pet', kind: 'drop', color: null, concept: 'bin.plastic', steps: ['step.empty'], note: null });
    pack.kinds = { 'drink-bottle': 'pet' };
    pack.sources[0].supports = [...pack.sources[0].supports, 'drink-bottle'];
    pack.evidence['drink-bottle'] = { source: 's1', kind: 'official', quote: 'Bottles apart' };
    return pack;
}

/** The same where even an empty spray can is hazardous waste, as in Ireland. */
function withAerosols(pack) {
    pack.bins.push({ id: 'poison', kind: 'drop', color: null, concept: 'bin.hazardous', steps: ['step.neverHousehold'], note: null });
    pack.routes.hazardous = 'poison';
    pack.evidence.hazardous = { source: 's1', kind: 'official', quote: 'About hazardous' };
    pack.kinds = { ...pack.kinds, aerosol: 'poison' };
    pack.sources[0].supports = [...pack.sources[0].supports, 'hazardous', 'aerosol'];
    pack.evidence.aerosol = { source: 's1', kind: 'official', quote: 'No spray cans, not even empty ones' };
    return pack;
}

describe('the validator', () => {
    test('accepts a bin for spray cans', () => expect(check(withAerosols(sample())).errors).toEqual([]));

    test('accepts a bin for drink bottles', () => expect(check(withBottles(sample()))).toEqual({ errors: [], warnings: expect.not.arrayContaining([expect.stringContaining('pet')]) }));

    test('accepts the sample', () => expect(check(sample()).errors).toEqual([]));

    test.each([
        ['a route without a source', p => { delete p.evidence.glass; p.sources[0].supports = p.sources[0].supports.filter(c => c !== 'glass'); }, 'glass: no source'],
        ['a gap declared by a new country', p => { delete p.evidence.glass; p.sources[0].supports = p.sources[0].supports.filter(c => c !== 'glass'); p.unverified = ['glass']; }, 'glass: no source'],
        ['no sources at all', p => { p.sources = []; p.evidence = {}; }, 'sources: missing'],
        ['a missing quote', p => { p.evidence.glass.quote = ' '; }, 'quote missing'],
        ['a source that is not a web address', p => { p.sources[0].url = 'the ministry'; }, 'not a web address'],
        ['an unknown source', p => { p.evidence.glass.source = 's9'; }, 'unknown source'],
        ['an unknown field', p => { p.rules = []; }, 'unknown field "rules"'],
        ['an unknown field in a bin', p => { p.bins[0].name = 'Paper'; }, 'unknown field "name"'],
        ['an unknown category', p => { p.routes.wood = 'rest'; }, 'unknown category "wood"'],
        ['an unknown bin', p => { p.routes.glass = 'gone'; }, 'unknown bin "gone"'],
        ['an unknown phrase', p => { p.bins[0].concept = 'bin.nothing'; }, 'missing in en'],
        ['a sentence instead of a key', p => { p.bins[0].steps = ['Rinse it.']; }, 'not a key'],
        ['another country’s phrase', p => { p.bins[0].steps = ['step.us.loose']; }, 'another country'],
        ['a hex colour', p => { p.bins[0].color = '#FF0000'; }, 'not in the palette'],
        ['a colour nobody stated', p => { p.bins[0].color = 'blue'; }, 'needs a colorSource'],
        ['a battery in a household bin', p => { p.routes.battery = 'rest'; }, 'leads to a household bin'],
        ['a household battery without a second check', p => {
            p.routes.battery = 'rest';
            p.householdAllowed = { battery: { source: 's1', quote: 'Put it in the bin' } };
        }, 'confirmedBy'],
        ['deposit bottles in a household bin', p => { p.deposit = { categories: ['glass'], bin: 'rest' }; }, 'must be a drop-off point'],
        ['soiled paper with clean paper', p => { p.soiled = { paper: 'paper' }; }, 'must go where residual waste goes'],
        ['a date in the future', p => { p.checked = '2999-01-01'; }, 'in the future'],
        ['an impossible date', p => { p.checked = '2026-02-31'; }, 'must be a date'],
        ['level A that varies by town', p => { p.level = 'A'; p.varies = ['glass']; }, 'level A'],
        ['level A on a secondary source', p => { p.level = 'A'; p.evidence.glass.kind = 'secondary'; }, 'level A'],
        ['level B without a residual bin', p => { delete p.routes.residual; }, 'no route for residual'],
        ['level C with a paper rule', p => { p.level = 'C'; }, 'level C'],
        ['a bin for a kind without a source', p => { p.kinds = { 'drink-bottle': 'shop' }; }, 'drink-bottle: no source'],
        ['a bin for a kind without a quote', p => { withBottles(p); p.evidence['drink-bottle'].quote = ''; }, 'quote missing'],
        ['a kind that leads nowhere', p => { withBottles(p); p.kinds['drink-bottle'] = 'gone'; }, 'unknown bin "gone"'],
        ['a bin of its own for cleaners', p => { withBottles(p); p.kinds.cleaner = 'rest'; }, '"cleaner" cannot have its own bin'],
        ['a bin for spray cans without a source', p => { withAerosols(p); delete p.evidence.aerosol; p.sources[0].supports.pop(); }, 'aerosol: no source'],
        ['a bin for spray cans without a quote', p => { withAerosols(p).evidence.aerosol.quote = ''; }, 'quote missing'],
        ['spray cans in a household bin', p => { withAerosols(p).kinds.aerosol = 'mixed'; }, 'kinds.aerosol: leads to a household bin'],
        ['spray cans in a container for glass', p => { withAerosols(p).kinds.aerosol = 'glass'; }, 'kinds.aerosol: "glass" also takes glass'],
        ['level C with a rule for bottles', p => { withBottles(p); p.level = 'C'; }, 'level C'],
        ['an unsuitable level', p => { p.level = 'D'; }, 'level']
    ])('rejects %s', (_, change, message) => {
        const pack = sample();
        change(pack);
        expect(check(pack).errors.join('\n')).toContain(message);
    });

    test('rejects weak contrast', () => {
        const palette = { ...packs.PALETTE, yellow: ['#FFD100', '#FFFFFF'] };
        expect(check(all.de, { palette }).errors.join()).toContain('weak contrast for yellow');
        for (const pair of [...Object.values(packs.PALETTE), packs.NEUTRAL]) expect(contrast(...pair)).toBeGreaterThanOrEqual(4.5);
    });

    test('allows a household battery with an official source and a second check', () => {
        const pack = sample();
        pack.routes.battery = 'rest';
        pack.householdAllowed = { battery: { source: 's1', quote: 'Put it in the bin', confirmedBy: 'second reviewer' } };
        expect(check(pack).errors).toEqual([]);
    });

    test('never crashes on broken input', () => {
        for (const pack of [null, [], 'x', {}, { ...sample(), bins: [null] }, { ...sample(), notes: 'x' }, { ...sample(), evidence: { glass: 1 } }]) {
            expect(check(pack).errors.length).toBeGreaterThan(0);
        }
    });
});

/** The shape the research agents write. */
function research() {
    const route = bin => ({ bin, evidence: 'official', source: 'https://example.org/a', quote: `About ${bin}`, note: '', checked: '2026-12-31' });
    const bin = (id, kind, more) => ({ id, name_local: `Bac ${id}`, name_en: id, color: null, kind, ...more });
    return {
        code: 'ZZ', name_en: 'Testland', languages: ['fr'], checked: '2026-12-31', varies_by_municipality: true, varies_note: 'By town.',
        bins: [bin('jaune', 'bin', { color: '#FFD100', color_source: 'https://example.org/colours', name_local_seen_in_source: true }),
            bin('verre', 'drop', { color: '#1B6E2C' }), bin('gris', 'bin'), bin('piles', 'drop'), bin('deee', 'drop'), bin('consigne', 'drop')],
        routes: {
            paper: route('jaune'), cardboard: route('jaune'), glass: route('verre'), plastic: route('jaune'), wrapper: route('gris'),
            metal: route('jaune'), carton: route('jaune'), organic: { ...route('gris'), evidence: 'unverified', source: null, quote: null },
            battery: route('piles'), electronics: route('deee'), hazardous: { ...route(null), evidence: 'unverified' },
            textile: { ...route('gris'), evidence: 'secondary' }, residual: route('gris')
        },
        deposit: { exists: true, bin: 'consigne', applies_to: ['plastic', 'metal'], evidence: 'official', source: 'https://example.org/b', quote: 'Deposit' }
    };
}
const convert = data => convertCountry(data, { phrases, timeZones: [] });

/** Loads a pack that is not on disk. */
async function useSample(pack) {
    const window = {};
    const fetch = async url => ({ ok: true, json: async () => clone(url.pathname.includes('countries/') ? pack : phrases[path.basename(url.pathname, '.json')]) });
    const document = { currentScript: { src: 'https://example.org/next/core/packs.js' } };
    new Function('window', 'document', 'fetch', 'module', fs.readFileSync(path.join(__dirname, '../../next/core/packs.js'), 'utf8'))(window, document, fetch, undefined);
    await window.EasyBin.packs.load(pack.id);
    return window.EasyBin.packs;
}

describe('research files', () => {
    test('become a valid pack that keeps sources and quotes', () => {
        const { pack, errors } = convert(research());
        expect(errors).toEqual([]);
        expect(pack).toMatchObject({ id: 'zz', level: 'B', routes: { paper: 'jaune', battery: 'piles' }, deposit: { categories: ['plastic', 'metal'], bin: 'consigne' } });
        expect(pack.evidence.paper).toEqual({ source: 's1', kind: 'official', quote: 'About jaune' });
        expect(pack.evidence.textile.kind).toBe('secondary');
        expect(check(pack).errors).toEqual([]);
    });

    test('a colour or a local name without a source is left out', () => {
        const [jaune, verre] = convert(research()).pack.bins;
        expect(jaune).toMatchObject({ color: 'yellow', printed: { fr: 'Bac jaune' } });
        expect(verre.color).toBeNull();
        expect(verre.printed).toBeUndefined();
    });

    test('unverified routes are not used', () => {
        const { pack, warnings } = convert(research());
        expect(pack.routes.organic).toBeUndefined();
        expect(warnings.join()).toContain('organic: unverified');
    });

    test.each([
        ['source', d => { d.routes.glass.source = ''; }, 'glass: no source'],
        ['quote', d => { d.routes.glass.quote = null; }, 'glass: no quote'],
        ['evidence', d => { delete d.routes.glass.evidence; }, 'evidence must be'],
        ['source for the deposit', d => { d.deposit.source = ''; }, 'deposit: no source'],
        ['usable route', d => { for (const route of Object.values(d.routes)) route.evidence = 'unverified'; }, 'too few sourced routes'],
        ['bins', d => { delete d.bins; }, 'needs code, bins and routes']
    ])('a country without %s is refused', (_, change, message) => {
        const data = research();
        change(data);
        const { pack, errors } = convert(data);
        expect(pack).toBeNull();
        expect(errors.join()).toContain(message);
    });

    test('a battery in a household bin is refused', () => {
        const data = research();
        data.routes.battery.bin = 'gris';
        expect(convert(data)).toMatchObject({ pack: null });
        expect(convert(data).errors.join()).toContain('household bin');
    });

    test('levels', () => {
        const data = research();
        data.varies_by_municipality = false;
        expect(convert(data).pack.level).toBe('B'); // one secondary source
        data.routes.textile.evidence = 'official';
        expect(convert(data).pack.level).toBe('A');
        data.level = 'B';
        expect(convert(data).pack.level).toBe('B');
        data.level = 'A';
        data.routes.residual.evidence = 'unverified';
        const { pack } = convert(data);
        expect(pack.level).toBe('C');
        expect(Object.keys(pack.routes)).toEqual(['battery', 'electronics']);
        expect(pack.deposit).toBeUndefined();
    });

    test('what the app says for such a country', async () => {
        const { pack } = convert(research());
        pack.exceptions = { 'pizza-box': 'jaune' };
        const app = await useSample(pack);
        expect(app.binFor({ category: 'plastic' }, 'zz')).toMatchObject({ id: 'zz-jaune', color: '#FFD100', printed: { fr: 'Bac jaune' }, note: { en: expect.stringContaining('towns') } });
        expect(app.binFor({ category: 'plastic', deposit: true }, 'zz').id).toBe('zz-consigne');
        expect(app.binFor({ category: 'glass' }, 'zz')).toMatchObject({ colorKnown: false, color: packs.NEUTRAL[0] });
        expect(app.binFor({ category: 'cardboard', dirty: true }, 'zz').id).toBe('zz-gris');
        expect(app.binFor({ category: 'cardboard', dirty: true, itemId: 'pizza-box' }, 'zz').id).toBe('zz-jaune');
        // An exception never outranks safety.
        expect(app.binFor({ category: 'battery', itemId: 'pizza-box' }, 'zz').id).toBe('zz-piles');

        expect(app.binFor({ category: 'organic' }, 'zz')).toMatchObject({ id: 'zz-ask', name: { en: 'Ask locally' } });
        const hazardous = app.binFor({ category: 'hazardous' }, 'zz');
        expect(hazardous).toMatchObject({ id: 'zz-ask', kind: 'drop' });
        expect(hazardous.steps[0].en).toBe('Never put it in a household bin.');
    });
});

/** What the model can say about one thing, in every country. */
describe.each(Object.keys(all))('%s: not empty yet', id => {
    beforeAll(() => packs.load(id));
    const KINDS = ['', 'drink-bottle', 'cleaner', 'aerosol'];
    const household = packs.CATEGORIES.filter(category => category !== 'unknown' && !packs.DANGEROUS.includes(category));
    const aerosolBin = all[id].kinds?.aerosol;
    const combinations = packs.CATEGORIES.flatMap(category => KINDS.flatMap(kind => [undefined, true, false].flatMap(dirty =>
        [false, true].flatMap(contaminated => [false, true].map(deposit => ({ category, kind, dirty, contaminated, deposit }))))));

    test('a cleaner bottle or spray can is hazardous waste until a person says it is empty', () => {
        const hazardous = packs.binFor({ category: 'hazardous' }, id);
        expect(hazardous.kind).toBe('drop');
        for (const item of combinations.filter(({ category, kind, dirty }) => household.includes(category) && ['cleaner', 'aerosol'].includes(kind) && dirty !== false)) {
            expect(packs.binFor(item, id)).toStrictEqual(hazardous);
            if (aerosolBin && item.kind === 'aerosol') continue; // see below
            expect(packs.sourceFor(item, id)).toEqual(packs.sourceFor({ category: 'hazardous' }, id));
            const question = packs.dirtCheck(item, id);
            if (item.dirty === true) expect(question).toBeNull();
            else {
                expect(question.question).toMatchObject({ en: 'Is it completely empty?', de: 'Ist es ganz leer?' });
                const empty = packs.binFor({ ...item, dirty: false }, id);
                for (const language of LANGUAGES) expect(question.advice[language]).toContain(empty.name[language]);
            }
        }
    });

    test('once empty it goes with its material, and never back for a deposit', () => {
        for (const category of household) for (const kind of aerosolBin ? ['cleaner'] : ['cleaner', 'aerosol']) {
            const item = { category, kind, dirty: false, contaminated: true, deposit: true };
            expect(packs.binFor(item, id)).toStrictEqual(packs.binFor({ category }, id));
            expect(packs.dirtCheck(item, id)).toBeNull();
        }
    });

    test('where even an empty spray can is hazardous waste, nobody is asked and nothing moves it', () => {
        // Whoever adds a country says it in both places: for the camera and for the typed search.
        expect(aerosolBin).toBe(['ch', 'dk', 'ie', 'no'].includes(id) ? all[id].routes.hazardous : undefined);
        expect(all[id].exceptions?.['empty-spray-can']).toBe(aerosolBin);
        // Norway takes food cans such as whipped cream with the metal.
        expect(all[id].exceptions?.['empty-cream-can']).toBe(id === 'no' ? undefined : aerosolBin);
        if (!aerosolBin) return;
        const hazardous = packs.binFor({ category: 'hazardous' }, id);
        const quoted = all[id].sources.find(source => source.id === all[id].evidence.aerosol.source).url;
        const metalBin = all[id].routes.residual;
        for (const mine of [null, metalBin]) {
            packs.setOverride(id, 'metal', mine);
            for (const item of combinations.filter(({ category, kind }) => household.includes(category) && kind === 'aerosol')) {
                expect(packs.binFor(item, id)).toStrictEqual(hazardous);
                expect(packs.dirtCheck(item, id)).toBeNull();
                expect(packs.sourceFor(item, id).url).toBe(quoted);
            }
            for (const itemId of ['empty-spray-can', 'empty-cream-can'].filter(itemId => all[id].exceptions[itemId])) {
                expect(packs.binFor({ category: 'metal', itemId }, id).id).toBe(hazardous.id);
                expect(packs.sourceFor({ category: 'metal', itemId }, id).url).toBe(quoted);
            }
        }
        expect(packs.binFor({ category: 'metal' }, id).id).toBe(`${id}-${metalBin}`);
        packs.setOverride(id, 'metal', null);
    });

    test('what is dangerous anyway stays so, and nobody is asked', () => {
        for (const item of combinations.filter(({ category }) => packs.DANGEROUS.includes(category))) {
            expect(packs.binFor(item, id)).toStrictEqual(packs.binFor({ category: item.category }, id));
            expect(packs.dirtCheck(item, id)).toBeNull();
        }
    });

    test('a drink bottle changes nothing without a bin of its own', () => {
        const own = all[id].kinds?.['drink-bottle'];
        expect(own).toBe({ ch: 'pet', kr: 'clearpet' }[id]);
        // Only plastic ones have their own bin.
        for (const item of combinations.filter(({ category, kind }) => kind === 'drink-bottle' && !(own && category === 'plastic'))) {
            expect(packs.binFor(item, id)).toStrictEqual(packs.binFor({ ...item, kind: '' }, id));
            expect(packs.dirtCheck(item, id)).toStrictEqual(packs.dirtCheck({ ...item, kind: '' }, id));
        }
    });

    test('every step fits the thing in the hand, and there is always one', () => {
        const packaging = ['glass', 'plastic', 'metal', 'carton', 'wrapper'];
        const FITS = {
            'step.flatten': ['paper', 'cardboard', 'carton'], 'step.empty': packaging, 'step.emptyNoWash': packaging, 'step.rinse': packaging,
            'step.wrapSharp': ['residual', 'glass'], 'step.wipeData': ['electronics'], 'step.keepClosed': ['hazardous'], 'step.tapeTerminals': ['battery', 'electronics']
        };
        for (const item of combinations.filter(({ kind }) => kind === '')) {
            const steps = packs.binFor(item, id).steps.map(step => step.en);
            expect(steps.length).toBeGreaterThan(0);
            for (const [key, categories] of Object.entries(FITS)) if (!categories.includes(item.category)) expect(steps).not.toContain(phrases.en[key]);
        }
        // The list of all bins is not about one thing: it keeps every step.
        for (const bin of packs.binsFor(id)) expect(bin.steps).toHaveLength(all[id].bins.find(({ id: own }) => bin.id === `${id}-${own}`).steps.length);
    });
});

describe('my bins and things that may not be empty', () => {
    test('the user\'s own bin counts only once the can is empty', () => {
        packs.setOverride('it', 'metal', 'glass');
        const can = { category: 'metal', kind: 'aerosol' };
        expect(packs.binFor(can, 'it').id).toBe('it-hazardous');
        expect(packs.dirtCheck(can, 'it').advice.en).toBe(`Once it is completely empty: ${packs.binFor({ category: 'metal' }, 'it').name.en}.`);
        expect(packs.binFor({ ...can, dirty: false }, 'it').id).toBe('it-glass');
    });
});

describe('a country that collects drink bottles apart', () => {
    const bottle = { category: 'plastic', kind: 'drink-bottle' };

    test('sends only plastic drink bottles there, with their own source', async () => {
        const app = await useSample(withBottles({ ...sample(), soiled: { plastic: 'rest' } }));
        expect(app.binFor(bottle, 'zz')).toMatchObject({ id: 'zz-pet', icon: 'plastic', steps: [{ en: 'Empty it completely.' }] });
        expect(app.sourceFor(bottle, 'zz')).toEqual({ url: 'https://example.org/a', publisher: 'Example', official: true });
        expect(app.binFor({ category: 'plastic', kind: '' }, 'zz').id).toBe('zz-mixed');
        expect(app.binFor({ category: 'glass', kind: 'drink-bottle' }, 'zz').id).toBe('zz-glass');
    });

    test('order: deposit, dirt, the user\'s own bin, kind, route', async () => {
        const pack = withBottles({ ...sample(), soiled: { plastic: 'rest' }, deposit: { categories: ['plastic'], bin: 'shop' } });
        pack.sources[0].supports.push('deposit');
        pack.evidence.deposit = { source: 's1', kind: 'official', quote: 'Deposit' };
        expect(check(pack).errors).toEqual([]);
        const app = await useSample(pack);
        const bin = more => app.binFor({ ...bottle, ...more }, 'zz').id;
        app.setOverride('zz', 'plastic', 'glass');
        expect([bin({ deposit: true, dirty: true }), bin({ dirty: true }), bin({})]).toEqual(['zz-shop', 'zz-rest', 'zz-glass']);
        expect(app.sourceFor(bottle, 'zz')).toBeNull();
        app.setOverride('zz', 'plastic', null);
        expect(bin({})).toBe('zz-pet');
        expect(app.dirtCheck({ ...bottle, contaminated: true }, 'zz')).not.toBeNull();
    });

    test('comes from a research file with a source, and without one it does not', () => {
        const data = research();
        data.bins.push({ id: 'pet', name_local: 'PET', color: null, kind: 'drop' });
        data.kinds = { 'drink-bottle': { bin: 'pet', evidence: 'official', source: 'https://example.org/pet', quote: 'PET bottles' } };
        const { pack, errors, warnings } = convert(data);
        expect(errors).toEqual([]);
        expect(pack).toMatchObject({ kinds: { 'drink-bottle': 'pet' }, evidence: { 'drink-bottle': { quote: 'PET bottles' } } });
        expect(warnings.join()).toContain('bin pet: only for drink-bottle');
        data.kinds['drink-bottle'].evidence = 'unverified';
        expect(convert(data).pack.kinds).toBeUndefined();
        data.kinds['drink-bottle'] = { bin: 'pet', evidence: 'official', source: 'https://example.org/pet' };
        expect(convert(data)).toMatchObject({ pack: null, errors: ['drink-bottle: no quote'] });
    });
});
