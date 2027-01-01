const { CATEGORIES, binFor, binsFor, dirtCheck, load, list, ids } = require('../../next/core/packs.js');

const LANGUAGES = ['en', 'de', 'it', 'pt'];
const REGIONS = ['us', 'de', 'it', 'br'];
beforeAll(() => Promise.all([list(), ...REGIONS.map(id => load(id))]));
const own = ['battery', 'electronics', 'hazardous', 'textile'];
const EXPECTED = {
    us: { paper: 'recycling', cardboard: 'recycling', glass: 'recycling', plastic: 'recycling', metal: 'recycling', carton: 'recycling', organic: 'compost', wrapper: 'trash', residual: 'trash' },
    de: { paper: 'paper', cardboard: 'paper', glass: 'glass', plastic: 'packaging', metal: 'packaging', carton: 'packaging', organic: 'organic', wrapper: 'packaging', residual: 'residual' },
    it: { paper: 'paper', cardboard: 'paper', glass: 'glass', plastic: 'packaging', metal: 'packaging', carton: 'paper', organic: 'organic', wrapper: 'packaging', residual: 'residual' },
    br: { paper: 'paper', cardboard: 'paper', glass: 'glass', plastic: 'plastic', metal: 'metal', carton: 'paper', organic: 'organic', wrapper: 'residual', residual: 'residual' }
};
// No source says where Brazilian households take hazardous waste.
const noRule = (region, category) => region === 'br' && category === 'hazardous';
const residualOf = region => `${region}-${EXPECTED[region].residual}`;

function luminance(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function expectWellFormed(bin) {
    expect(['bin', 'drop']).toContain(bin.kind);
    const [hi, lo] = [luminance(bin.color), luminance(bin.textColor)].sort((a, b) => b - a);
    expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5);
    expect(bin.steps.length).toBeGreaterThan(0);
    for (const text of [bin.name, ...bin.steps, ...(bin.note ? [bin.note] : [])]) {
        for (const lang of LANGUAGES) expect(text[lang]).toEqual(expect.stringMatching(/\S/));
    }
}

const cases = REGIONS.flatMap(region => CATEGORIES.map(category => [region, category]));

test('lists the contract categories and regions', () => {
    expect(CATEGORIES).toEqual(['paper', 'cardboard', 'glass', 'plastic', 'wrapper', 'metal', 'carton', 'organic',
        'battery', 'electronics', 'hazardous', 'textile', 'residual', 'unknown']);
    expect(ids()).toEqual(expect.arrayContaining(REGIONS));
});

test.each(cases)('%s routes %s', (region, category) => {
    const bin = binFor({ category }, region);
    const suffix = category === 'unknown' || own.includes(category) ? category : EXPECTED[region][category];
    expect(bin.id).toBe(`${region}-${noRule(region, category) ? 'ask' : suffix}`);
    expectWellFormed(bin);
});

test.each(REGIONS)('%s never puts batteries, electronics or hazardous waste in a household bin', region => {
    for (const category of ['battery', 'electronics', 'hazardous']) {
        for (const contaminated of [false, true]) {
            for (const deposit of [false, true]) {
                const bin = binFor({ category, contaminated, deposit }, region);
                expect(bin.kind).toBe('drop');
                expect(bin.id).toBe(`${region}-${noRule(region, category) ? 'ask' : category}`);
            }
        }
    }
});

test.each(REGIONS)('%s sends material to residual waste once a person says it is dirty', region => {
    for (const category of ['paper', 'cardboard', 'glass', 'plastic', 'metal', 'carton', 'textile']) {
        expect(binFor({ category, contaminated: true }, region).id).toBe(binFor({ category }, region).id);
        const bin = binFor({ category, contaminated: true, dirty: true }, region);
        expect(bin.id).toBe(residualOf(region));
        expectWellFormed(bin);
    }
    expect(binFor({ category: 'organic', dirty: true }, region).id).toBe(`${region}-${EXPECTED[region].organic}`);
});

test('German deposit containers go back to the shop, even when not empty', () => {
    for (const category of ['glass', 'plastic', 'metal']) {
        expect(binFor({ category, deposit: true }, 'de').id).toBe('de-deposit');
        expect(binFor({ category, deposit: true, dirty: true }, 'de').id).toBe('de-deposit');
    }
    expect(binFor({ category: 'paper', deposit: true }, 'de').id).toBe('de-paper');
    expectWellFormed(binFor({ category: 'glass', deposit: true }, 'de'));
});

test('deposit has no own destination outside Germany', () => {
    expect(binFor({ category: 'glass', deposit: true }, 'it').id).toBe('it-glass');
    const us = binFor({ category: 'plastic', deposit: true }, 'us');
    expect(us.id).toBe('us-recycling');
    expect(us.steps.map(s => s.en).join(' ')).toMatch(/refund a deposit/);
});

test('German glass is a glass container, not the yellow bin', () => {
    expect(binFor({ category: 'glass' }, 'de')).toMatchObject({ id: 'de-glass', kind: 'drop' });
});

test('unknown input gives a clear not-sure answer', () => {
    for (const item of [undefined, {}, { category: 'banana' }]) {
        expect(binFor(item, 'de')).toMatchObject({ id: 'de-unknown', name: { en: 'Not sure' } });
    }
});

test('an unsupported region never gets the rules of another one', () => {
    expect(() => binFor({ category: 'glass' }, 'zz')).toThrow('not loaded');
    expect(() => binsFor('zz')).toThrow('not loaded');
    expect(() => dirtCheck({ category: 'glass', contaminated: true }, 'zz')).toThrow('not loaded');
});

test.each(REGIONS)('binsFor(%s) holds every destination once, household bins first', region => {
    const bins = binsFor(region);
    bins.forEach(expectWellFormed);
    const ids = bins.map(b => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const category of CATEGORIES.filter(c => c !== 'unknown' && !noRule(region, c))) expect(ids).toContain(binFor({ category }, region).id);
    const kinds = bins.map(b => b.kind);
    expect(kinds.slice(kinds.indexOf('drop'))).not.toContain('bin');
});

test('returned bins are copies: adding advice does not change the rules', () => {
    const before = binFor({ category: 'paper' }, 'de').steps.length;
    binFor({ category: 'paper' }, 'de').steps.push({});
    binFor({ category: 'paper', dirty: true }, 'de');
    expect(binFor({ category: 'paper' }, 'de').steps).toHaveLength(before);
    expect(binsFor('de').find(b => b.id === 'de-residual').steps).toHaveLength(1);
});

test.each(REGIONS)('%s asks about dirt only where the answer changes the bin', region => {
    for (const category of ['paper', 'cardboard', 'glass', 'plastic', 'metal', 'carton', 'textile']) {
        const { question, advice } = dirtCheck({ category, contaminated: true }, region);
        const residual = binFor({ category: 'residual' }, region).name;
        for (const lang of LANGUAGES) {
            expect(question[lang]).toMatch(/\?$/);
            expect(advice[lang]).toContain(residual[lang]);
        }
        expect(dirtCheck({ category, contaminated: false }, region)).toBeNull();
        for (const dirty of [true, false]) expect(dirtCheck({ category, contaminated: true, dirty }, region)).toBeNull();
    }
    for (const category of ['wrapper', 'organic', 'battery', 'electronics', 'hazardous', 'residual', 'unknown']) {
        expect(dirtCheck({ category, contaminated: true }, region)).toBeNull();
    }
});

test('a German deposit bottle needs no question', () => {
    expect(dirtCheck({ category: 'plastic', contaminated: true, deposit: true }, 'de')).toBeNull();
    expect(dirtCheck({ category: 'plastic', contaminated: true, deposit: true }, 'it')).not.toBeNull();
});
