/**
 * Collection reminders as a calendar file (RFC 5545 .ics), built from the weekdays a
 * user's bins are collected. No server: the file is made in the browser and the phone's
 * own calendar app gives the alarm. Times are floating (no time zone), so a reminder
 * stays at the same local time across time zone and daylight saving changes.
 */
(function () {
    const WEEKDAY_NAMES = Object.freeze({
        sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2,
        wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4,
        friday: 5, fri: 5, saturday: 6, sat: 6
    });
    // RFC 5545 day codes, indexed by JavaScript weekday (0 = Sunday).
    const ICS_DAYS = Object.freeze(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']);
    // Order in which BYDAY lists are written: Monday first.
    const MONDAY_FIRST = Object.freeze([1, 2, 3, 4, 5, 6, 0]);
    const DEFAULT_TITLE = 'Bin collection';

    function fail(message) {
        throw new TypeError(message);
    }

    // 'Tue', 'tuesday', 'TUES' -> 2 (0 = Sunday). Throws for anything else.
    function weekdayIndex(name) {
        const key = typeof name === 'string' ? name.trim().toLowerCase() : '';
        if (!Object.prototype.hasOwnProperty.call(WEEKDAY_NAMES, key)) fail(`Unknown weekday: ${String(name)}`);
        return WEEKDAY_NAMES[key];
    }

    // Unique weekday indexes (0 = Sunday), in Monday-first order.
    function normalizeWeekdays(weekdays) {
        if (!Array.isArray(weekdays) || weekdays.length === 0) fail('Choose at least one weekday');
        const chosen = new Set(weekdays.map(weekdayIndex));
        return MONDAY_FIRST.filter(day => chosen.has(day));
    }

    function parseDate(value) {
        const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        if (!match) fail(`Date must be YYYY-MM-DD: ${String(value)}`);
        const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
        const date = new Date(Date.UTC(year, month - 1, day));
        if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
            fail(`Not a real date: ${value}`);
        }
        return date;
    }

    function parseTime(value) {
        const match = typeof value === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
        if (!match) fail(`Time must be HH:MM (24 hours): ${String(value)}`);
        return { hours: match[1], minutes: match[2] };
    }

    const pad = (n, width = 2) => String(n).padStart(width, '0');

    function icsDate(date) {
        return `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
    }

    function icsStamp(date) {
        return `${icsDate(date)}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
    }

    // RFC 5545 text escaping.
    function escapeText(text) {
        return String(text)
            .replace(/\\/g, '\\\\')
            .replace(/;/g, '\\;')
            .replace(/,/g, '\\,')
            .replace(/\r\n|\r|\n/g, '\\n');
    }

    function utf8Length(codePoint) {
        if (codePoint < 0x80) return 1;
        if (codePoint < 0x800) return 2;
        if (codePoint < 0x10000) return 3;
        return 4;
    }

    // Lines are at most 75 octets; continuation lines start with one space. Never splits a character.
    function foldLine(line) {
        const parts = [];
        let current = '';
        let size = 0;
        let limit = 75;
        for (const char of line) {
            const width = utf8Length(char.codePointAt(0));
            if (size + width > limit) {
                parts.push(current);
                current = char;
                size = width;
                limit = 74;
            } else {
                current += char;
                size += width;
            }
        }
        parts.push(current);
        return parts.join('\r\n ');
    }

    // Stable identifier from the settings, so importing the same reminder twice updates it.
    function stableUid(key) {
        let hash = 0x811c9dc5;
        for (let i = 0; i < key.length; i++) {
            hash ^= key.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return `easybin-collection-${hash.toString(16).padStart(8, '0')}@easybin`;
    }

    /**
     * Build the .ics text.
     * @param {object} options
     * @param {string[]} options.weekdays collection days, e.g. ['tue', 'friday']
     * @param {string} options.startDate first date the reminders may fall on, YYYY-MM-DD (UTC calendar date)
     * @param {string} [options.time='19:00'] local time of the reminder
     * @param {number} [options.daysBefore=1] reminder this many days before collection (0 = same day)
     * @param {number} [options.everyWeeks=1] 1 = every week, 2 = every second week, up to 4
     * @param {number} [options.durationMinutes=15]
     * @param {number} [options.alarmMinutesBefore=0] alarm this many minutes before the reminder
     * @param {string} [options.title='Bin collection']
     * @param {string} [options.description='']
     * @param {Date} [options.now=new Date()] timestamp for the file (DTSTAMP)
     * @returns {string} calendar text with CRLF line endings
     */
    function buildCollectionIcs(options = {}) {
        const days = normalizeWeekdays(options.weekdays);
        const start = parseDate(options.startDate);
        const { hours, minutes } = parseTime(options.time === undefined ? '19:00' : options.time);
        const daysBefore = options.daysBefore === undefined ? 1 : options.daysBefore;
        const everyWeeks = options.everyWeeks === undefined ? 1 : options.everyWeeks;
        const duration = options.durationMinutes === undefined ? 15 : options.durationMinutes;
        const alarm = options.alarmMinutesBefore === undefined ? 0 : options.alarmMinutesBefore;
        if (!Number.isInteger(daysBefore) || daysBefore < 0 || daysBefore > 6) fail('daysBefore must be 0 to 6');
        if (!Number.isInteger(everyWeeks) || everyWeeks < 1 || everyWeeks > 4) fail('everyWeeks must be 1 to 4');
        if (!Number.isInteger(duration) || duration < 1) fail('durationMinutes must be a positive whole number');
        if (!Number.isInteger(alarm) || alarm < 0) fail('alarmMinutesBefore must be 0 or more');

        // Reminder weekdays: the collection days shifted back by daysBefore.
        const reminderDays = [...new Set(days.map(day => (day - daysBefore + 7 * 2) % 7))];
        const ordered = MONDAY_FIRST.filter(day => reminderDays.includes(day));
        const byDay = ordered.map(day => ICS_DAYS[day]).join(',');

        // First reminder on or after the start date.
        const first = new Date(start.getTime());
        for (let i = 0; i < 7 && !reminderDays.includes(first.getUTCDay()); i++) {
            first.setUTCDate(first.getUTCDate() + 1);
        }

        const title = options.title === undefined ? DEFAULT_TITLE : String(options.title);
        const description = options.description === undefined ? '' : String(options.description);
        const now = options.now instanceof Date ? options.now : new Date();
        const uid = stableUid(JSON.stringify([ordered, hours, minutes, daysBefore, everyWeeks, title]));

        const lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//EasyBin//Collection reminders//EN',
            'CALSCALE:GREGORIAN',
            'BEGIN:VEVENT',
            `UID:${uid}`,
            `DTSTAMP:${icsStamp(now)}`,
            `DTSTART:${icsDate(first)}T${hours}${minutes}00`,
            `DURATION:PT${duration}M`,
            `RRULE:FREQ=WEEKLY;INTERVAL=${everyWeeks};BYDAY=${byDay}`,
            `SUMMARY:${escapeText(title)}`,
            ...(description ? [`DESCRIPTION:${escapeText(description)}`] : []),
            'TRANSP:TRANSPARENT',
            'BEGIN:VALARM',
            alarm === 0 ? 'TRIGGER:PT0S' : `TRIGGER:-PT${alarm}M`,
            'ACTION:DISPLAY',
            `DESCRIPTION:${escapeText(title)}`,
            'END:VALARM',
            'END:VEVENT',
            'END:VCALENDAR'
        ];
        return lines.map(foldLine).join('\r\n') + '\r\n';
    }

    /**
     * Offer the file as a download in the browser. Returns false where there is no document.
     */
    function downloadIcs(ics, filename = 'bin-collection.ics') {
        if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function'
            || typeof Blob === 'undefined') {
            return false;
        }
        const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
    }

    const api = { buildCollectionIcs, downloadIcs, weekdayIndex, foldLine, escapeText, DEFAULT_TITLE };
    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, api);
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
