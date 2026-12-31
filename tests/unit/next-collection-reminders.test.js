const {
    buildCollectionIcs,
    downloadIcs,
    weekdayIndex,
    foldLine,
    escapeText
} = require('../../next/modules/collection-reminders.js');

const NOW = new Date(Date.UTC(2026, 11, 31, 10, 30, 5));
const build = (options) => buildCollectionIcs({ startDate: '2027-01-01', now: NOW, ...options });
const unfold = text => text.replace(/\r\n /g, '');
const eventLines = text => unfold(text).split('\r\n');
const propertyOf = (text, name) => {
    const line = eventLines(text).find(l => l.startsWith(`${name}:`) || l.startsWith(`${name};`));
    return line === undefined ? undefined : line.slice(line.indexOf(':') + 1);
};
const utf8Bytes = s => Buffer.byteLength(s, 'utf8');

describe('weekday names', () => {
    test.each([
        ['sunday', 0], ['Mon', 1], ['TUE', 2], ['tues', 2], ['wednesday', 3], ['Thu', 4], ['friday', 5], ['sat', 6]
    ])('reads %s as %i', (name, index) => {
        expect(weekdayIndex(name)).toBe(index);
    });

    test('rejects unknown or empty names', () => {
        expect(() => weekdayIndex('funday')).toThrow(TypeError);
        expect(() => weekdayIndex('')).toThrow(TypeError);
        expect(() => weekdayIndex(3)).toThrow(TypeError);
    });
});

describe('collection reminders calendar file', () => {
    test('is a calendar with one weekly event on the day before collection, in CRLF lines', () => {
        const ics = build({ weekdays: ['tue'] });

        expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
        expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
        expect(ics.split('\n').every(line => line === '' || line.endsWith('\r'))).toBe(true);
        expect(propertyOf(ics, 'RRULE')).toBe('FREQ=WEEKLY;INTERVAL=1;BYDAY=MO');
        // 2027-01-01 is a Friday; the first Monday on or after it is 4 January, 19:00 by default.
        expect(propertyOf(ics, 'DTSTART')).toBe('20270104T190000');
        expect(propertyOf(ics, 'DURATION')).toBe('PT15M');
        expect(propertyOf(ics, 'DTSTAMP')).toBe('20261231T103005Z');
    });

    test('puts one reminder per collection weekday, Monday first, with Sunday last', () => {
        const ics = build({ weekdays: ['sunday', 'friday', 'tue'], daysBefore: 0 });
        expect(propertyOf(ics, 'RRULE')).toBe('FREQ=WEEKLY;INTERVAL=1;BYDAY=TU,FR,SU');
    });

    test('shifts a collection on Monday back to Sunday when reminding a day before', () => {
        const ics = build({ weekdays: ['mon'], startDate: '2027-01-01' });
        expect(propertyOf(ics, 'RRULE')).toBe('FREQ=WEEKLY;INTERVAL=1;BYDAY=SU');
        // First Sunday on or after Friday 1 January 2027 is 3 January.
        expect(propertyOf(ics, 'DTSTART')).toBe('20270103T190000');
    });

    test('removes duplicate weekdays', () => {
        const ics = build({ weekdays: ['tue', 'Tuesday', 'tues'], daysBefore: 0 });
        expect(propertyOf(ics, 'RRULE')).toBe('FREQ=WEEKLY;INTERVAL=1;BYDAY=TU');
    });

    test('starts on the first reminder day when the start date is one', () => {
        const ics = build({ weekdays: ['tue'], daysBefore: 0, startDate: '2027-01-05', time: '07:45' });
        expect(propertyOf(ics, 'DTSTART')).toBe('20270105T074500');
    });

    test('supports every second week', () => {
        const ics = build({ weekdays: ['wed'], everyWeeks: 2, daysBefore: 0 });
        expect(propertyOf(ics, 'RRULE')).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=WE');
    });

    test('alarm: at the reminder time by default, or minutes before when asked', () => {
        expect(propertyOf(build({ weekdays: ['tue'] }), 'TRIGGER')).toBe('PT0S');
        expect(propertyOf(build({ weekdays: ['tue'], alarmMinutesBefore: 60 }), 'TRIGGER')).toBe('-PT60M');
    });

    test('is deterministic for the same settings and changes when the weekdays change', () => {
        const a = build({ weekdays: ['tue', 'fri'] });
        const later = build({ weekdays: ['tue', 'fri'], now: new Date(0) });
        expect(later.replace(/DTSTAMP:.*\r\n/, '')).toBe(a.replace(/DTSTAMP:.*\r\n/, ''));
        expect(propertyOf(a, 'UID')).toBe(propertyOf(build({ weekdays: ['fri', 'tue'] }), 'UID'));
        expect(propertyOf(a, 'UID')).not.toBe(propertyOf(build({ weekdays: ['tue'] }), 'UID'));
        expect(propertyOf(a, 'UID')).toMatch(/^easybin-collection-[0-9a-f]{8}@easybin$/);
    });

    test('escapes text values', () => {
        const ics = build({ weekdays: ['tue'], title: 'Glass, paper; metal\\cans', description: 'Line one\nLine two' });
        expect(propertyOf(ics, 'SUMMARY')).toBe('Glass\\, paper\\; metal\\\\cans');
        expect(propertyOf(ics, 'DESCRIPTION')).toBe('Line one\\nLine two');
    });

    test('omits the description when none is given', () => {
        expect(propertyOf(build({ weekdays: ['tue'] }), 'DESCRIPTION')).toBe('Bin collection');
        expect(eventLines(build({ weekdays: ['tue'] })).filter(l => l.startsWith('DESCRIPTION:'))).toHaveLength(1);
    });

    test('folds long lines to at most 75 octets and keeps multi-byte characters whole', () => {
        const description = 'Gelbe Tonne für Verpackungen — 🥫 '.repeat(12);
        const ics = build({ weekdays: ['tue'], description });

        for (const line of ics.split('\r\n')) {
            expect(utf8Bytes(line)).toBeLessThanOrEqual(75);
        }
        expect(propertyOf(ics, 'DESCRIPTION')).toBe(escapeText(description));
    });

    test('lines have the structure of a valid calendar: every BEGIN has its END', () => {
        const ics = build({ weekdays: ['tue', 'fri'], alarmMinutesBefore: 30, description: 'x' });
        const stack = [];
        for (const line of eventLines(ics)) {
            const [name, value] = [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1)];
            if (name === 'BEGIN') stack.push(value);
            if (name === 'END') expect(stack.pop()).toBe(value);
        }
        expect(stack).toEqual([]);
    });

    test.each([
        [{ weekdays: [] }, /Choose at least one weekday/],
        [{ weekdays: undefined }, /Choose at least one weekday/],
        [{ weekdays: ['funday'] }, /Unknown weekday/],
        [{ weekdays: ['tue'], startDate: '2027-02-30' }, /Not a real date/],
        [{ weekdays: ['tue'], startDate: '01/02/2027' }, /YYYY-MM-DD/],
        [{ weekdays: ['tue'], time: '7pm' }, /HH:MM/],
        [{ weekdays: ['tue'], time: '24:00' }, /HH:MM/],
        [{ weekdays: ['tue'], daysBefore: 7 }, /daysBefore/],
        [{ weekdays: ['tue'], everyWeeks: 0 }, /everyWeeks/],
        [{ weekdays: ['tue'], durationMinutes: 0 }, /durationMinutes/],
        [{ weekdays: ['tue'], alarmMinutesBefore: -5 }, /alarmMinutesBefore/]
    ])('rejects invalid settings %#', (options, message) => {
        expect(() => build(options)).toThrow(message);
    });
});

describe('folding and escaping helpers', () => {
    test('folds a plain long line into 75-octet pieces that rejoin to the original', () => {
        const line = 'SUMMARY:' + 'a'.repeat(200);
        const folded = foldLine(line);
        const pieces = folded.split('\r\n');
        expect(pieces.every(p => utf8Bytes(p) <= 75)).toBe(true);
        expect(pieces.slice(1).every(p => p.startsWith(' '))).toBe(true);
        expect(pieces.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line);
    });

    test('escapes backslash, semicolon, comma and newlines', () => {
        expect(escapeText('a\\b;c,d\ne\r\nf')).toBe('a\\\\b\\;c\\,d\\ne\\nf');
    });
});

describe('downloading the file', () => {
    afterEach(() => {
        delete global.URL.createObjectURL;
        delete global.URL.revokeObjectURL;
        jest.restoreAllMocks();
    });

    test('returns false where the browser cannot create a file', () => {
        expect(downloadIcs('BEGIN:VCALENDAR\r\n')).toBe(false);
    });

    test('offers the calendar text as a named download', () => {
        global.URL.createObjectURL = jest.fn(() => 'blob:collection');
        global.URL.revokeObjectURL = jest.fn();
        jest.useFakeTimers();
        const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        const ics = build({ weekdays: ['tue'] });
        expect(downloadIcs(ics, 'bins.ics')).toBe(true);

        const blob = global.URL.createObjectURL.mock.calls[0][0];
        expect(blob.type).toBe('text/calendar;charset=utf-8');
        expect(click).toHaveBeenCalledTimes(1);
        expect(document.querySelector('a[download]')).toBeNull(); // removed after the click
        jest.runOnlyPendingTimers();
        expect(global.URL.revokeObjectURL).toHaveBeenCalledWith('blob:collection');
        jest.useRealTimers();
    });
});
