const impact = require('../../src/js/impact');

const item = (primaryBin, material, isContaminated = false) => ({ primaryBin, material, isContaminated });
const day = d => new Date(2026, 11, d, 12);

test.each([
    [item('recyclable', 'Aluminum'), 0.13],
    [item('recyclable', 'Cardboard'), 0.10],
    [item('recyclable', 'Glass'), 0.06],
    [item('recyclable', 'PET'), 0.04],
    [item('recyclable', 'Textile'), 0.05],
    [item('recyclable', null), 0.05],
    [item('organic', 'Food'), 0.02],
    [item('hazardous', 'Steel'), 0],
    [item('general-waste', 'Plastic'), 0],
    [item('recyclable', 'Glass', true), 0]
])('CO2 estimate is fixed per item (%#)', (input, expected) => {
    expect(impact.co2For(input)).toBe(expected);
});

test('the same scans always give the same totals', () => {
    const run = () => [item('recyclable', 'PET'), item('recyclable', 'Aluminum'), item('organic')]
        .reduce((stats, scan) => impact.addScan(stats, scan, day(1)), impact.emptyStats());
    expect(run()).toEqual(run());
    expect(run()).toMatchObject({ items: 3, co2Kg: 0.19, streak: 1 });
});

test('failed identifications do not count', () => {
    expect(impact.addScan(impact.emptyStats(), item('error'))).toEqual(impact.emptyStats());
});

test('streak grows on consecutive days and restarts after a gap', () => {
    let stats = impact.addScan(impact.emptyStats(), item('organic'), day(1));
    stats = impact.addScan(stats, item('organic'), day(2));
    expect(stats.streak).toBe(2);
    stats = impact.addScan(stats, item('organic'), day(2));
    expect(stats.streak).toBe(2);
    expect(impact.addScan(stats, item('organic'), day(5)).streak).toBe(1);
});

test('accuracy comes only from user feedback', () => {
    let stats = impact.emptyStats();
    expect(impact.accuracy(stats)).toBeNull();
    stats = impact.addFeedback(impact.addFeedback(stats, true), false);
    expect(impact.accuracy(stats)).toBe(50);
});

test('records, stores and renders the tiles', () => {
    const store = {};
    localStorage.getItem.mockImplementation(key => store[key] || null);
    localStorage.setItem.mockImplementation((key, value) => { store[key] = value; });
    document.body.innerHTML = '<b id="items-sorted"></b><b id="co2-saved"></b><b id="accuracy-rate"></b>';
    impact.recordScan(item('recyclable', 'Glass'));
    impact.recordFeedback(true);
    expect(document.body.textContent).toBe('10.06100');
});

test('damaged or full storage does not break the app', () => {
    localStorage.getItem.mockReturnValue('{broken');
    expect(impact.load()).toEqual(impact.emptyStats());
    localStorage.setItem.mockImplementation(() => { throw new Error('full'); });
    expect(() => impact.recordScan(item('organic'))).not.toThrow();
});
