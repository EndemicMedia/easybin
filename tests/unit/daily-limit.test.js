const limit = require('../../src/js/daily-limit');

const store = {};
beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
    localStorage.getItem.mockImplementation(key => store[key] || null);
    localStorage.setItem.mockImplementation((key, value) => { store[key] = value; });
});

const morning = new Date(2027, 0, 1, 8);

test('allows exactly the given number of scans in one day', () => {
    for (let scan = 0; scan < 50; scan++) {
        expect(limit.reached(50, morning)).toBe(false);
        limit.record(morning);
    }
    expect(limit.reached(50, morning)).toBe(true);
    expect(limit.reached(50, new Date(2027, 0, 1, 23, 59))).toBe(true);
});

test('starts again at local midnight', () => {
    limit.record(morning);
    expect(new Date(limit.resetsAt(morning))).toEqual(new Date(2027, 0, 2));
    expect(limit.used(new Date(2027, 0, 2))).toBe(0);
});

test('damaged or unavailable storage does not block scanning', () => {
    localStorage.getItem.mockReturnValue('{broken');
    expect(limit.used()).toBe(0);
    localStorage.setItem.mockImplementation(() => { throw new Error('full'); });
    expect(() => limit.record()).not.toThrow();
});

test('an empty or odd stored count reads as zero, using today by default', () => {
    expect(limit.used()).toBe(0);
    limit.record();
    expect(limit.used()).toBe(1);
    expect(limit.reached(1)).toBe(true);
    const stored = JSON.parse(store['easybin-daily-scans']);
    store['easybin-daily-scans'] = JSON.stringify({ day: stored.day, used: -3 });
    expect(limit.used()).toBe(0);
    expect(new Date(limit.resetsAt()).getTime()).toBeGreaterThan(Date.now());
});
