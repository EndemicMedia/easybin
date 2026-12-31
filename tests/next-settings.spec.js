/* Voice, collection reminders and the first guess of the country. The AI is always mocked, and so is the voice. */
const fs = require('fs');
const { test, expect } = require('@playwright/test');

const SHOTS = process.env.SHOTS_DIR;
const item = (name, category, more = {}) => ({ name, category, confidence: 0.95, contaminated: false, deposit: false, ...more });

async function open(page, view, { settings = { language: 'en', region: 'de' }, items = [item('AA battery', 'battery')], voices = ['en-US', 'de-DE'] } = {}) {
    await page.route('https://llm.endemicmedia.com/**', route => route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn' }) }));
    await page.addInitScript(({ settings, voices }) => {
        if (settings && !localStorage.getItem('easybin-next-settings')) localStorage.setItem('easybin-next-settings', JSON.stringify(settings));
        window.said = [];
        const engine = { speaking: false, getVoices: () => voices.map(lang => ({ name: lang, lang, localService: true })), addEventListener() {}, removeEventListener() {},
            speak(utterance) { if (utterance.text) { window.said.push(`${utterance.lang}: ${utterance.text}`); engine.speaking = true; } },
            cancel() { if (engine.speaking) window.said.push('stop'); engine.speaking = false; } };
        Object.defineProperty(window, 'speechSynthesis', { value: engine });
        window.SpeechSynthesisUtterance = function (text) { this.text = text; };
    }, { settings: settings && { installHintDismissed: true, ...settings }, voices });
    await page.setViewportSize(view === 'desktop' ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    await page.goto(`/next/index.html?mode=${view}`);
    await expect(page.locator('.shutter, .check')).toBeEnabled();
}

const openSettings = page => page.locator('.chip.settings').click();
const said = page => page.evaluate(() => window.said);
const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/set-${name}.png` });
async function scan(page) {
    await page.locator('.shutter, .check').click();
    await expect(page.locator('.binname')).toBeVisible();
}

for (const view of ['phone', 'desktop']) {
    test.describe(`voice, ${view}`, () => {
        test('is silent until the speaker is tapped, warns first, and a second tap stops it', async ({ page }) => {
            await open(page, view);
            await scan(page);
            expect(await said(page)).toEqual([]);
            const speaker = page.getByRole('button', { name: 'Read aloud' });
            await shot(page, `${view}-speaker`);
            await speaker.click();
            expect(await said(page)).toEqual(['en-US: AA battery. Never put it in a household bin. Take it to: Battery collection box. Drop it in the box at any shop that sells batteries.']);
            await speaker.click();
            expect((await said(page)).at(-1)).toBe('stop');
        });

        test('reads each answer once it is switched on, and stops with the answer', async ({ page }) => {
            await open(page, view, { items: [item('Yoghurt tub', 'plastic', { contaminated: true })] });
            await openSettings(page);
            const toggle = page.getByRole('switch', { name: /Read answers aloud/ });
            await expect(toggle).not.toBeChecked();
            await toggle.click();
            await expect(toggle).toBeChecked();
            await toggle.scrollIntoViewIfNeeded();
            await shot(page, `${view}-voice`);
            await page.keyboard.press('Escape');
            await scan(page);
            await expect.poll(() => said(page)).toEqual(['en-US: Yoghurt tub. Goes in: Yellow bin / bag (packaging). Is it empty, with no leftovers in it?']);
            await page.locator('.dirt').getByRole('button', { name: 'No' }).click();
            await expect.poll(async () => (await said(page)).at(-1)).toContain('Goes in: Residual waste.');
            await page.getByRole('button', { name: 'Close' }).click();
            await expect.poll(async () => (await said(page)).at(-1)).toBe('stop');
            await page.reload();
            await openSettings(page);
            await expect(toggle).toBeChecked();
        });
    });
}

test('without a voice for the language nothing is offered', async ({ page }) => {
    await open(page, 'phone', { settings: { language: 'en', region: 'de', voice: true }, voices: ['de-DE'] });
    await scan(page);
    await expect(page.getByRole('button', { name: 'Read aloud' })).toHaveCount(0);
    expect(await said(page)).toEqual([]);
    await page.getByRole('button', { name: 'Close' }).click();
    await openSettings(page);
    await expect(page.getByRole('switch')).toBeDisabled();
    await expect(page.locator('.switch')).toContainText('no voice for this language');
    await page.getByRole('radio', { name: 'Deutsch' }).check();
    await expect(page.getByRole('switch')).toBeEnabled();
});

/** The file the button gives, as its unfolded lines. */
async function calendarFile(page) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Add to calendar' }).click()]);
    expect(download.suggestedFilename()).toBe('easybin.ics');
    return fs.readFileSync(await download.path(), 'utf8').replace(/\r\n /g, '').split('\r\n');
}

for (const view of ['phone', 'desktop']) {
    test(`collection reminders, ${view}`, async ({ page }) => {
        await page.clock.setFixedTime(new Date('2027-01-06T10:00:00'));
        await open(page, view);
        await openSettings(page);
        await page.getByRole('button', { name: /Collection reminders/ }).click();
        await page.getByRole('button', { name: 'Add to calendar' }).click();
        await expect(page.locator('.reminders .status')).toHaveText('Choose at least one day.');

        // Weekly, two days, the evening before.
        await page.getByLabel('Which bin?').selectOption({ label: 'Organic bin' });
        await page.getByRole('checkbox', { name: 'Monday' }).check();
        await page.getByRole('checkbox', { name: 'Thursday' }).check();
        await shot(page, `${view}-reminders`);
        let lines = await calendarFile(page);
        expect(lines).toEqual(expect.arrayContaining(['SUMMARY:Put out: Organic bin', 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=WE,SU', 'DTSTART:20270106T190000', 'TRIGGER:PT0S']));
        await expect(page.locator('.reminders .status')).toHaveText(/Saved/);

        // Every second Tuesday, on the morning; the date says which week.
        await page.getByLabel('How often?').selectOption({ label: 'Every 2 weeks' });
        await page.getByRole('button', { name: 'Add to calendar' }).click();
        await expect(page.locator('.reminders .status')).toHaveText('Enter the date of the next collection.');
        await page.getByLabel('Next collection').fill('2027-01-12');
        lines = await calendarFile(page);
        expect(lines).toEqual(expect.arrayContaining(['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO', 'DTSTART:20270111T190000']));
        await page.getByRole('radio', { name: 'Same morning' }).check();
        lines = await calendarFile(page);
        expect(lines).toEqual(expect.arrayContaining(['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU', 'DTSTART:20270112T070000']));

        await page.keyboard.press('Escape');
        await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    });
}

test.describe('country from the time zone', () => {
    const region = page => page.evaluate(() => [window.EasyBin.store.settings().region, window.EasyBin.store.chosen('region')]);

    for (const view of ['phone', 'desktop']) {
        test.describe(view, () => {
            test.use({ timezoneId: 'Europe/Paris', locale: 'en-US' });

            test('asks on the first start, and only switches on a yes', async ({ page }) => {
                await open(page, view, { settings: null });
                await expect(page.locator('.suggest')).toContainText('You seem to be here: France. Use the rules from there?');
                expect(await region(page)).toEqual(['us', false]);
                await shot(page, `${view}-suggest`);
                await page.getByRole('button', { name: 'Use France' }).click();
                await expect(page.locator('.chip.settings')).toContainText('France');
                await expect(page.locator('.suggest')).toHaveCount(0);
                expect(await region(page)).toEqual(['fr', true]);
                await page.reload();
                await expect(page.locator('.chip.settings')).toContainText('France');
                await expect(page.locator('.suggest')).toHaveCount(0);
            });

            test('a no is kept, and a saved choice is never questioned', async ({ page }) => {
                await open(page, view, { settings: null });
                await page.getByRole('button', { name: 'Keep United States' }).click();
                await page.reload();
                await expect(page.locator('.chip.settings')).toContainText('United States');
                await expect(page.locator('.suggest')).toHaveCount(0);
                await page.evaluate(() => window.EasyBin.store.save({ region: 'it' }));
                await page.reload();
                await expect(page.locator('.chip.settings')).toContainText('Italy');
                await expect(page.locator('.suggest')).toHaveCount(0);
            });
        });
    }

    test.describe('in Britain', () => {
        test.use({ timezoneId: 'Europe/London', locale: 'en-GB' });
        test('says whose rules are shown and lets the person choose', async ({ page }) => {
            await open(page, 'phone', { settings: null });
            await expect(page.locator('.suggest')).toContainText('You seem to be here: United Kingdom. You see these rules: United States.');
            await page.getByRole('button', { name: 'Choose a country' }).click();
            await page.getByRole('radio', { name: 'England' }).check();
            await page.keyboard.press('Escape');
            await expect(page.locator('.chip.settings')).toContainText('England');
            await expect(page.locator('.suggest')).toHaveCount(0);
        });
    });

    test.describe('position outside the borders we have', () => {
        test.use({ timezoneId: 'Europe/Paris', geolocation: { latitude: 48.8566, longitude: 2.3522 }, permissions: ['camera', 'geolocation'] });
        test('takes the country of the time zone', async ({ page }) => {
            await open(page, 'phone');
            await openSettings(page);
            await page.getByRole('button', { name: 'Use my location' }).click();
            await expect(page.locator('.status').first()).toContainText('Region set to France.');
        });
    });
});
