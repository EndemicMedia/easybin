/* Collection reminders: a calendar file for the phone's own calendar. Shown in a dialog of phone/app.js. */
(function () {
    const EasyBin = (window.EasyBin = window.EasyBin || {});
    const { html, useState } = window.htmPreact;
    const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const TIMES = { 1: '19:00', 0: '07:00' }; // the evening before, the same morning

    const iso = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    // Noon keeps the day right when the clocks change.
    const at = day => new Date(`${day}T12:00:00`);

    function CollectionReminders({ language, bins, t }) {
        const [form, setForm] = useState({ bin: 0, everyWeeks: 1, days: [], next: '', daysBefore: 1, time: TIMES[1] });
        const [status, setStatus] = useState('');
        const change = changes => { setForm({ ...form, ...changes }); setStatus(''); };
        const weekday = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
        const fullDay = new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' });
        const monday = i => new Date(Date.UTC(2024, 0, 1 + i));
        const weekly = form.everyWeeks === 1;

        function save(event) {
            event.preventDefault();
            if (weekly ? !form.days.length : !form.next) return setStatus(weekly ? 'reminderNoDay' : 'reminderNoDate');
            let { days } = form;
            let start = new Date();
            if (!weekly) {
                // The date says which day and which of the weeks.
                start = at(form.next);
                days = [DAYS[(start.getDay() + 6) % 7]];
                start.setDate(start.getDate() - form.daysBefore);
            }
            const ics = EasyBin.buildCollectionIcs({
                weekdays: days, startDate: iso(start), time: form.time, daysBefore: form.daysBefore, everyWeeks: form.everyWeeks,
                title: t('reminderTitle', { bin: bins[form.bin] })
            });
            setStatus(EasyBin.downloadIcs(ics, 'easybin.ics') ? 'reminderSaved' : 'reminderFailed');
        }

        return html`<form class="keyform reminders" onSubmit=${save}>
            <p>${t('reminderText')}</p>
            <label for="reminder-bin">${t('reminderBin')}</label>
            <select id="reminder-bin" onChange=${event => change({ bin: Number(event.target.value) })}>
                ${bins.map((bin, i) => html`<option value=${i} selected=${i === form.bin}>${bin}</option>`)}</select>
            <label for="reminder-repeat">${t('reminderRepeat')}</label>
            <select id="reminder-repeat" onChange=${event => change({ everyWeeks: Number(event.target.value) })}>
                ${[1, 2, 3, 4].map(n => html`<option value=${n} selected=${n === form.everyWeeks}>${t('reminderWeeks', { n })}</option>`)}</select>
            ${weekly ? html`<fieldset>
                <legend>${t('reminderDays')}</legend>
                <div class="choices days">${DAYS.map((day, i) => html`<label class="choice"><input type="checkbox" name="day" value=${day} aria-label=${fullDay.format(monday(i))}
                    checked=${form.days.includes(day)} onChange=${event => change({ days: event.target.checked ? [...form.days, day] : form.days.filter(other => other !== day) })} />
                    <span>${weekday.format(monday(i))}</span></label>`)}</div>
            </fieldset>` : html`<label for="reminder-next">${t('reminderNext')}</label>
                <input id="reminder-next" type="date" min=${iso(new Date())} value=${form.next} onInput=${event => change({ next: event.target.value })} />`}
            <fieldset>
                <legend>${t('reminderWhen')}</legend>
                <div class="choices">${[1, 0].map(before => html`<label class="choice"><input type="radio" name="before" value=${before} checked=${before === form.daysBefore}
                    onChange=${() => change({ daysBefore: before, time: TIMES[before] })} /><span>${t(before ? 'reminderBefore' : 'reminderSame')}</span></label>`)}</div>
            </fieldset>
            <label for="reminder-time">${t('reminderTime')}</label>
            <input id="reminder-time" type="time" required value=${form.time} onInput=${event => change({ time: event.target.value })} />
            <button type="submit" class="primary">${t('reminderSave')}</button>
            <p class="status" role="status">${status && t(status)}</p>
            <p class="fine">${t('reminderNote')}</p>
        </form>`;
    }

    EasyBin.CollectionReminders = CollectionReminders;
})();
