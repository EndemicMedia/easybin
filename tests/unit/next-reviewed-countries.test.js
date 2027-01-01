/** What the source review of the researched countries decided, so a later conversion cannot undo it unnoticed. */
const packs = require('../../next/core/packs.js');
const { readPacks } = require('../../tools/validate-packs.js');
const { countryForTimeZone } = require('../../next/modules/country-from-timezone.js');
const { packFor } = require('../../next/shared/store.js');

const all = readPacks();
const REVIEWED = ['at', 'au', 'be', 'br', 'ch', 'co', 'dk', 'es', 'fi', 'fr', 'gb-eng', 'ie', 'kr', 'nl', 'no', 'pt', 'se', 'sg'];
// Routes the research proposed, or the app might expect, that the sources do not support.
const ASK = {
    at: [], au: ['organic'], be: ['organic', 'hazardous', 'textile'], br: ['hazardous'], co: ['textile'], es: ['organic', 'textile'],
    fr: [], 'gb-eng': ['wrapper', 'hazardous', 'textile'], nl: [], no: ['wrapper'], pt: ['wrapper', 'organic'],
    se: [], sg: ['organic', 'hazardous'], ch: [], dk: [], fi: [], ie: [], kr: []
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

describe('Switzerland and South Korea collect PET drink bottles apart', () => {
    test.each([['ch', 'pet', 'sammelsack'], ['kr', 'clearpet', 'plastic']])('%s: a water bottle and a shampoo bottle go to different places', (id, bottles, plastic) => {
        expect(packs.binFor({ category: 'plastic', kind: 'drink-bottle' }, id).id).toBe(`${id}-${bottles}`);
        expect(packs.binFor({ category: 'plastic' }, id).id).toBe(`${id}-${plastic}`);
        expect(packs.sourceFor({ category: 'plastic', kind: 'drink-bottle' }, id).url).not.toBe(packs.sourceFor({ category: 'plastic' }, id).url);
    });

    test('Switzerland says what to do where the plastic bag is not sold', () => {
        for (const category of ['plastic', 'carton', 'wrapper']) {
            const bin = packs.binFor({ category }, 'ch');
            expect(bin.steps[0].en).toMatch(/costs money and is not sold everywhere.*the rest in the refuse/);
            expect(bin.note.en).toMatch(/differ between towns/);
        }
    });

    test('South Korea shows the printed Korean name on every bin and says that only clear bottles count', () => {
        for (const bin of packs.binsFor('kr')) expect(bin.printed.ko).toMatch(/[가-힣]/);
        expect(packs.binFor({ category: 'plastic', kind: 'drink-bottle' }, 'kr').steps[0].en).toMatch(/Clear bottles only/);
    });
});

describe.each(['ch', 'dk', 'ie'])('%s: even an empty spray can is hazardous waste', id => {
    test('when the search knows the thing', () => {
        for (const itemId of ['empty-spray-can', 'empty-cream-can']) {
            const bin = packs.binFor({ category: 'metal', itemId }, id);
            expect(bin.kind).toBe('drop');
            expect(bin.id).toBe(packs.binFor({ category: 'hazardous' }, id).id);
        }
    });

    test('and the bin for metal says so within the three steps a station shows', () => {
        expect(packs.binFor({ category: 'metal' }, id).steps.slice(0, 3).map(step => step.en)).toContainEqual(expect.stringMatching(/No spray cans here, not even empty ones/));
    });
});

test('what goes elsewhere than its material: pizza boxes, drinking glasses, foil bags, blisters, bones', () => {
    expect(packs.binFor({ category: 'cardboard', itemId: 'pizza-box' }, 'ie').id).toBe('ie-recycling');
    // The search calls a greasy pizza box a dirty pizza box.
    expect(packs.binFor({ category: 'cardboard', itemId: 'pizza-box', dirty: true }, 'ie').id).toBe('ie-brown');
    expect(packs.sourceFor({ category: 'cardboard', dirty: true }, 'ie').url).toMatch(/food-waste/);
    expect(packs.sourceFor({ category: 'plastic', dirty: true }, 'ie').url).toMatch(/nappies/);
    expect(packs.binFor({ category: 'cardboard', itemId: 'pizza-box-clean' }, 'dk').id).toBe('dk-rest');
    expect(packs.binFor({ category: 'residual', itemId: 'drinking-glass' }, 'dk').id).toBe('dk-glas');
    expect(packs.binFor({ category: 'residual', itemId: 'wine-glass' }, 'dk').id).toBe('dk-glas');
    for (const itemId of ['chip-bag', 'coffee-bag', 'pill-blister']) expect(packs.binFor({ category: 'wrapper', itemId }, 'fi').id).toBe('fi-seka');
    expect(packs.binFor({ category: 'wrapper', itemId: 'pill-blister' }, 'ch').id).toBe('ch-kehricht');
    for (const itemId of ['bones', 'eggshell', 'tea-bag']) expect(packs.binFor({ category: 'organic', itemId }, 'kr').id).toBe('kr-general');
    expect(packs.binFor({ category: 'metal' }, 'kr').steps.map(step => step.en).join()).toMatch(/only once no gas is left.*hazardous waste/);
});

test('deposit: back to the shop in Denmark, Finland and Ireland, glass only in South Korea, none in Switzerland', () => {
    for (const id of ['dk', 'fi', 'ie']) expect(packs.binFor({ category: 'plastic', kind: 'drink-bottle', deposit: true }, id).id).toMatch(/-(pant|pantti|return)$/);
    expect(packs.binFor({ category: 'glass', deposit: true }, 'kr').id).toBe('kr-deposit');
    expect(packs.binFor({ category: 'plastic', kind: 'drink-bottle', deposit: true }, 'kr').id).toBe('kr-clearpet');
    expect(all.ch.deposit).toBeUndefined();
});

test.each([['Europe/Zurich', 'ch'], ['Asia/Seoul', 'kr'], ['Europe/Dublin', 'ie'], ['Europe/Copenhagen', 'dk'], ['Europe/Helsinki', 'fi']])('the time zone %s leads to %s', (zone, id) => {
    const code = countryForTimeZone(zone).toLowerCase();
    expect(packFor(code, Object.keys(all))).toEqual({ id, part: false });
    expect(all[id].timeZones).toContain(zone);
});

test('the English rules are not picked by a British time zone, which also covers Scotland and Wales', () => {
    expect(all['gb-eng'].timeZones).toEqual([]);
});

test('no deposit is announced before the English scheme starts', () => {
    expect(all['gb-eng'].deposit).toBeUndefined();
});
