const tz = require('../../next/modules/country-from-timezone.js');
const REGIONS = require('../../next/data/countries.json').filter(country => country.timeZones.length) // England shares its zone with Scotland and Wales
    .map(country => country.id);

describe('country from time zone', () => {
    test.each([
        ['Europe/Berlin', 'DE'],
        ['America/New_York', 'US'],
        ['Europe/Rome', 'IT'],
        ['America/Sao_Paulo', 'BR'],
        ['Europe/Paris', 'FR'],
        ['Asia/Tokyo', 'JP'],
        ['Australia/Sydney', 'AU'],
        ['Africa/Johannesburg', 'ZA']
    ])('%s is in %s', (zone, code) => {
        expect(tz.countryForTimeZone(zone)).toBe(code);
        expect(tz.suggestCountry(zone)).toEqual({ code, timeZone: zone });
    });

    test('every country with a rule pack can be suggested from a time zone', () => {
        for (const region of REGIONS) {
            expect(tz.zonesForCountry(region).length).toBeGreaterThan(0);
            expect(tz.zonesForCountry(region).map(z => tz.countryForTimeZone(z))).toContain(region.toUpperCase());
        }
    });

    test('matches the zone name regardless of letter case', () => {
        expect(tz.countryForTimeZone('europe/berlin')).toBe('DE');
        expect(tz.countryForTimeZone('AMERICA/NEW_YORK')).toBe('US');
    });

    test('accepts older names that some systems still report', () => {
        expect(tz.countryForTimeZone('Asia/Calcutta')).toBe('IN');
        expect(tz.canonicalZone('Asia/Calcutta')).toBe('Asia/Kolkata');
        expect(tz.suggestCountry('Asia/Calcutta')).toEqual({ code: 'IN', timeZone: 'Asia/Kolkata' });
    });

    test.each([
        ['Mars/Olympus_Mons'],
        ['UTC'],
        ['Etc/UTC'],
        [''],
        ['   '],
        [null],
        [undefined],
        [42]
    ])('gives no suggestion for %p, so the user is asked', zone => {
        expect(tz.countryForTimeZone(zone)).toBeNull();
        expect(tz.suggestCountry(zone)).toBeNull();
    });

    test('every zone the browser can report maps to exactly one country', () => {
        const unmapped = Intl.supportedValuesOf('timeZone').filter(zone => tz.countryForTimeZone(zone) === null);
        expect(unmapped).toEqual([]);
    });

    test('lists the zones of a country', () => {
        expect(tz.zonesForCountry('de')).toContain('Europe/Berlin');
        expect(tz.zonesForCountry('US')).toEqual(expect.arrayContaining(['America/New_York', 'America/Los_Angeles']));
        expect(tz.zonesForCountry('XX')).toEqual([]);
        expect(tz.zonesForCountry()).toEqual([]);
    });

    test('reads the device time zone without asking for location', () => {
        const device = tz.deviceTimeZone();
        expect(typeof device === 'string' || device === null).toBe(true);
        expect(tz.suggestFromDevice()).toEqual(tz.suggestCountry(device));
    });

    test('reports no device time zone when Intl is unavailable', () => {
        const original = Intl.DateTimeFormat;
        Intl.DateTimeFormat = function () { throw new Error('no Intl'); };
        try {
            expect(tz.deviceTimeZone()).toBeNull();
            expect(tz.suggestFromDevice()).toBeNull();
        } finally {
            Intl.DateTimeFormat = original;
        }
    });
});

describe('the rules for a country', () => {
    const store = require('../../next/shared/store');
    const ids = require('../../next/data/countries.json').map(country => country.id);
    afterEach(() => { delete window.EasyBin; });

    test('London leads to England, marked as a part of the country', () => {
        expect(store.packFor(tz.countryForTimeZone('Europe/London').toLowerCase(), ids)).toEqual({ id: 'gb-eng', part: true });
        expect(store.packFor('gb-eng', ids)).toEqual({ id: 'gb-eng', part: true });
        expect(store.packFor('fr', ids)).toEqual({ id: 'fr', part: false });
        for (const none of ['jp', 'g', '', undefined]) expect(store.packFor(none, ids)).toBeNull();
    });

    test('the first guess for en-GB is England, other languages as before', () => {
        window.EasyBin = { packs: { ids: () => ids } };
        const regions = ['en-GB', 'en-US', 'en', 'en-IE', 'de-AT', 'de-CH', 'pt-PT', 'pt'].map(locale => store.guess(locale).region);
        expect(regions).toEqual(['gb-eng', 'us', 'us', 'us', 'at', 'de', 'pt', 'br']);
    });
});
