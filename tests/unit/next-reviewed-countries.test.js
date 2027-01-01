/** What the source review of the researched countries decided, so a later conversion cannot undo it unnoticed. */
const packs = require('../../next/core/packs.js');
const { readPacks } = require('../../tools/validate-packs.js');

const all = readPacks();
const REVIEWED = ['at', 'au', 'be', 'br', 'co', 'es', 'fr', 'gb-eng', 'nl', 'no', 'pt', 'se', 'sg'];
// Routes the research proposed, or the app might expect, that the sources do not support.
const ASK = {
    at: [], au: ['organic'], be: ['organic', 'hazardous', 'textile'], br: ['hazardous'], co: ['textile'], es: ['organic', 'textile'],
    fr: [], 'gb-eng': ['wrapper', 'hazardous', 'textile'], nl: [], no: ['wrapper'], pt: ['wrapper', 'organic'],
    se: [], sg: ['organic', 'hazardous']
};

beforeAll(() => Promise.all(REVIEWED.map(id => packs.load(id))));

describe.each(REVIEWED)('%s', id => {
    test('never sends batteries, electronics or hazardous waste to a household bin', () => {
        for (const category of packs.DANGEROUS) {
            for (const dirty of [undefined, false, true]) {
                expect(packs.binFor({ category, contaminated: true, dirty }, id).kind).toBe('drop');
            }
        }
        expect(all[id].householdAllowed).toBeUndefined();
    });

    test('says "ask locally" exactly where the review found no support', () => {
        const open = packs.CATEGORIES.filter(category => category !== 'unknown' && !all[id].routes[category]);
        expect(open.sort()).toEqual([...ASK[id]].sort());
        for (const category of open) expect(packs.binFor({ category }, id).id).toBe(`${id}-ask`);
    });
});

test('Singapore: e-waste bins take only some devices, so electronics get their own answer', () => {
    const bin = packs.binFor({ category: 'electronics' }, 'sg');
    expect(bin).toMatchObject({ id: 'sg-electronics', kind: 'drop' });
    expect(bin.printed).toBeUndefined();
    expect(bin.steps[1].en).toMatch(/E-waste bins take computers and phones\. For other appliances/); // the station shows three steps
    expect(packs.binFor({ category: 'battery' }, 'sg').printed.en).toBe('E-waste bin');
});

test('countries whose plastic bottles have their own collection wait until the app can tell them apart', () => {
    for (const id of ['ch', 'kr', 'fi', 'gb']) expect(all[id]).toBeUndefined();
});

test('the English rules are not picked by a British time zone, which also covers Scotland and Wales', () => {
    expect(all['gb-eng'].timeZones).toEqual([]);
});

test('no deposit is announced before the English scheme starts', () => {
    expect(all['gb-eng'].deposit).toBeUndefined();
});
