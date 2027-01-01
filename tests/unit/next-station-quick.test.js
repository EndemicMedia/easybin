/** @jest-environment node */
const quick = require('../../next/station/quick.js');
const { ITEMS } = require('../../next/search/items.js');
const countries = require('../../next/data/countries.json');

const shipped = ['en', 'de', 'it', 'pt'];
const regions = countries.map(country => country.id);
const link = data => Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)).toString('base64url');
const decode = data => quick.decodeSetup(link(data), { regions, languages: shipped });

test('every country has twelve different things that exist', () => {
    const ids = ITEMS.map(entry => entry.id);
    for (const region of regions) {
        const choices = quick.choices(region);
        expect(new Set(choices).size).toBe(12);
        expect(choices.filter(id => !ids.includes(id))).toEqual([]);
    }
});

test('a setup link survives the round trip, without PIN or camera', () => {
    const setup = {
        region: 'de', language: 'de', languages: ['de', 'en'], autoCapture: false, sensitivity: 'high', speak: true,
        cameraId: 'secret', pin: { salt: 'a', hash: 'b' },
        bins: { de: [{ id: 'de-glass', enabled: true, name: 'Glas für alle', color: '#003366' }], it: [] }
    };
    const text = quick.encodeSetup(setup);
    expect(Buffer.from(text, 'base64url').toString()).not.toMatch(/secret|hash|salt/);
    const read = quick.decodeSetup(text, { regions, languages: shipped });
    expect(read).toEqual({ region: 'de', language: 'de', languages: ['de', 'en'], autoCapture: false, sensitivity: 'high', speak: true, bins: setup.bins.de });
});

test('a link is not trusted', () => {
    expect(quick.decodeSetup('%%%', { regions, languages: shipped })).toBeNull();
    expect(decode('no json')).toBeNull();
    expect(decode(null)).toBeNull();
    expect(decode({ region: 'zz' })).toBeNull();
    expect(decode({ region: 'de', pad: 'x'.repeat(9000) })).toBeNull();
    expect(decode({ region: 'de', language: 'xx', languages: ['xx', 'en', 'en'], sensitivity: 'max', speak: 'yes', cameraId: 'a', pin: {} }))
        .toEqual({ region: 'de', languages: ['en'], bins: undefined });
    expect(quick.cleanBins([
        { id: 'de-glass', enabled: 'yes', color: 'url(x)', name: 'x'.repeat(41) },
        { id: 'de-paper', enabled: true, name: 'A\u0000\u202EB', color: '#ABCDEF' },
        { id: 'de-paper', enabled: false },
        { id: 'nowhere', enabled: true }, null
    ], ['de-glass', 'de-paper'])).toEqual([{ id: 'de-glass', enabled: false }, { id: 'de-paper', enabled: true, name: 'AB', color: '#ABCDEF' }]);
});

test('language buttons: own languages and English, at most four, the default always', () => {
    expect(quick.languageButtons({ local: ['nl', 'fr', 'de'], shipped, language: 'en' })).toEqual(['en', 'de']);
    expect(quick.languageButtons({ local: ['pt'], shipped, language: 'it' })).toEqual(['en', 'it', 'pt']);
    expect(quick.languageButtons({ chosen: ['de'], shipped, language: 'en' })).toEqual(['en', 'de']);
    const many = ['en', 'de', 'it', 'pt', 'es'];
    expect(quick.languageButtons({ chosen: many, shipped: many, language: 'es' })).toEqual(['en', 'de', 'it', 'es']);
});

test('an answer stays 8 s, longer with more text, at most 14 s', () => {
    expect(quick.answerMs(50)).toBe(8000);
    expect(quick.answerMs(280)).toBe(11500);
    expect(quick.answerMs(2000)).toBe(14000);
});

test('a PIN is stored salted and hashed', async () => {
    const stored = await quick.makePin('4711');
    const again = await quick.makePin('4711');
    expect(stored.hash).not.toBe(again.hash);
    expect(JSON.stringify(stored)).not.toContain('4711');
    expect(await quick.checkPin('4711', stored)).toBe(true);
    expect(await quick.checkPin('4712', stored)).toBe(false);
    expect(await quick.checkPin('', stored)).toBe(false);
});

test('five wrong tries make the screen wait a minute', () => {
    let lock;
    for (let i = 0; i < 4; i++) lock = quick.wrongTry(lock, 1000);
    expect(quick.waitSeconds(lock, 1000)).toBe(0);
    lock = quick.wrongTry(lock, 1000);
    expect(quick.waitSeconds(lock, 1000)).toBe(60);
    expect(quick.waitSeconds(lock, 61000)).toBe(0);
    expect(quick.waitSeconds({ until: 1e13 }, 0)).toBe(60);
});
