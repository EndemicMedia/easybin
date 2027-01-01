const Impact = require('../../src/js/impact');
const rules = require('../../next/core/packs');
beforeAll(() => Promise.all(['us', 'de', 'it', 'br', 'gb-eng', 'es', 'fr'].map(id => rules.load(id))));
const history = require('../../next/core/history');
const figures = require('../../next/core/figures');

const OLD = 'trashSeparatorHistory_v2';
const NEW = 'easybin-next-history';
let data;
let full;

const old = (id, minute, item = {}, more = {}) => ({
    id, timestamp: new Date(2026, 5, 1, 12, minute).toISOString(), image: `data:${id}`, region: 'de', language: 'en',
    item: { itemName: 'Thing', primaryBin: 'recyclable', primaryConfidence: 0.9, material: 'Glass', isContaminated: false, ...item }, ...more
});
const seed = list => { data[OLD] = JSON.stringify(list); };
const shrink = async image => `small ${image}`;
const ids = () => history.read().map(e => e.id);

beforeEach(() => {
    data = {};
    full = Infinity;
    localStorage.getItem.mockImplementation(key => (key in data ? data[key] : null));
    localStorage.setItem.mockImplementation((key, value) => {
        if (key === NEW && value.length > full) throw new Error('full');
        data[key] = String(value);
    });
    localStorage.removeItem.mockImplementation(key => { delete data[key]; });
    window.Impact = Impact;
    window.EasyBin = { ...rules, store: require('../../next/shared/store'), history, figures };
});

// bin type, material, contaminated -> the bins of the old app: us, de, it, br
test.each([
    ['recyclable', 'Paper', false, 'recycling paper paper paper'],
    ['recyclable', 'cardboard', false, 'recycling paper paper paper'],
    ['recyclable', 'Glass', false, 'recycling glass glass glass'],
    ['recyclable', 'PET', false, 'recycling packaging packaging plastic'],
    ['recyclable', 'Polypropylene', false, 'recycling packaging packaging plastic'],
    ['recyclable', 'Aluminium', false, 'recycling packaging packaging metal'],
    ['recyclable', 'tin', false, 'recycling packaging packaging metal'],
    ['recyclable', null, false, 'recycling packaging packaging plastic'],
    ['recyclable', 'PET', true, 'trash residual residual residual'],
    ['general-waste', 'Plastic', false, 'trash residual residual residual'],
    ['organic', 'Food', false, 'compost organic organic organic'],
    ['hazardous', 'Chemicals', false, 'hazardous hazardous hazardous hazardous']
])('an old %s / %s (dirty: %s) keeps its bin', (primaryBin, material, isContaminated, expected) => {
    const { items: [item] } = history.fromOld(old('a', 1, { primaryBin, material, isContaminated }));
    expect(['us', 'de', 'it', 'br'].map(r => rules.binFor(item, r).id.split('-')[1]).join(' ')).toBe(expected);
});

test('an old battery becomes a battery', () => {
    const category = itemName => history.fromOld(old('a', 1, { primaryBin: 'hazardous', material: null, itemName })).items[0].category;
    expect(['AA Battery', 'Batteria', 'Pilha AA', 'Akku', 'Paint can'].map(category)).toEqual(['battery', 'battery', 'battery', 'battery', 'hazardous']);
});

test('unusable old entries are skipped', async () => {
    seed([null, 'x', {}, old('a', 1, { primaryBin: 'error' }), old('b', 2, {}, { timestamp: 'never' }), old('c', 3, { itemName: '' }), old('ok', 4)]);
    await history.importOld(shrink);
    expect(ids()).toEqual(['ok']);
    data[OLD] = '{broken';
    expect(await history.importOld(shrink)).toBeNull();
});

test('an old entry keeps the country it was sorted for, if it has a usable one', () => {
    expect(history.fromOld(old('a', 1)).region).toBe('de');
    for (const region of [undefined, '', '../x', 7]) expect(history.fromOld(old('a', 1, {}, { region }))).not.toHaveProperty('region');
});

test('correcting an item leaves the country of the entry alone', () => {
    history.add({ id: 'a', at: 1, region: 'de', items: [{ name: 'x', category: 'glass' }] });
    history.replaceItem('a', 0, { name: 'z', category: 'paper' });
    expect(history.read()[0]).toMatchObject({ region: 'de', items: [{ name: 'z' }] });
});

test('imports once, keeps the old copy, brings later scans, and deleted ones stay away', async () => {
    seed([old('b', 2), old('a', 1)]);
    history.add({ id: 'mine', at: Date.now(), thumb: '', items: [{ name: 'x', category: 'glass' }] });
    await history.importOld(shrink);
    expect(ids()).toEqual(['mine', 'b', 'a']);
    expect(history.read()[1].thumb).toBe('small data:b');
    expect(JSON.parse(data[OLD])).toHaveLength(2);
    expect(await history.importOld(shrink)).toBeNull();

    history.remove('b');
    expect(JSON.parse(data[OLD]).map(e => e.id)).toEqual(['a']);
    seed([old('c', 3), ...JSON.parse(data[OLD])]);
    await history.importOld(shrink);
    expect(ids()).toEqual(['mine', 'c', 'a']);

    expect(history.clear()).toEqual([]);
    expect(data[OLD]).toBeUndefined();
    expect(ids()).toEqual([]);
});

test('keeps 100 entries, fewer when the storage is full', () => {
    for (let i = 0; i < 105; i++) history.add({ id: `n${i}`, at: i, thumb: '', items: [{ name: 'x', category: 'glass' }] });
    expect(ids()).toHaveLength(100);
    full = 1000;
    expect(history.add({ id: 'last', at: 200, thumb: '', items: [{ name: 'x', category: 'glass' }] })[0].id).toBe('last');
    expect(ids().length).toBeLessThan(20);
});

test('replaces one item of an entry', () => {
    history.add({ id: 'a', at: 1, items: [{ name: 'x', category: 'glass' }, { name: 'y', category: 'metal' }] });
    history.replaceItem('a', 1, { name: 'z', category: 'paper' });
    expect(history.read()[0].items.map(i => i.name)).toEqual(['x', 'z']);
});

const item = (category, more) => ({ name: 'x', category, contaminated: false, deposit: false, ...more });

test('figures go into the totals of the old app', () => {
    data['easybin-impact-v1'] = JSON.stringify({ items: 40, co2Kg: 2, confirmed: 3, rejected: 1, streak: 0, lastDay: null });
    figures.record([item('metal'), item('glass', { dirty: true }), item('battery'), item('organic')], 'de');
    expect(Impact.load()).toMatchObject({ items: 44, co2Kg: 2.15, confirmed: 3, streak: 1 });
    figures.correct(item('metal'), item('residual'), 'de');
    expect(Impact.load()).toMatchObject({ items: 44, co2Kg: 2.02 });
});

test('a wrapper counts where it is recycled', () => {
    expect(figures.shape(item('wrapper'), 'br').primaryBin).toBe('general-waste');
    expect(figures.shape(item('wrapper'), 'de').primaryBin).toBe('recyclable');
    expect(figures.shape(item('organic'), 'us').primaryBin).toBe('organic');
});

test('earlier scans are added once and leave the streak alone', () => {
    const entries = [{ id: 'a', items: [item('metal'), item('paper')] }];
    figures.backfill(entries, 'de');
    figures.backfill(entries, 'de');
    expect(Impact.load()).toMatchObject({ items: 2, co2Kg: 0.23, streak: 0, lastDay: null });
});

test('milestones', () => {
    const reached = stats => figures.milestones(stats).filter(m => m.reached).map(m => m.key);
    expect(reached({ items: 0, streak: 0 })).toEqual([]);
    expect(reached({ items: 10, streak: 7 })).toEqual(['milestone1', 'milestone10', 'milestoneWeek']);
    expect(reached({ items: 100, streak: 1 })).toHaveLength(3);
});

test('the figures follow the bin in every country, whatever its bins are called', () => {
    const bin = (category, region) => figures.shape({ category }, region).primaryBin;
    expect(bin('residual', 'gb-eng')).toBe('general-waste');
    expect(bin('organic', 'gb-eng')).toBe('organic');
    expect(bin('glass', 'gb-eng')).toBe('recyclable');
    expect(bin('residual', 'fr')).toBe('general-waste');
    expect(bin('organic', 'es')).toBe('general-waste'); // no rule: nothing is claimed
    for (const region of ['gb-eng', 'es', 'fr', 'de']) for (const category of ['battery', 'electronics', 'hazardous']) expect(bin(category, region)).toBe('hazardous');
});
