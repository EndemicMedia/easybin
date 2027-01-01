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

    for (const [who, locale] of [['a British phone', 'en-GB'], ['an American phone in London', 'en-US']]) {
        test.describe(who, () => {
            test.use({ timezoneId: 'Europe/London', locale, geolocation: { latitude: 51.5074, longitude: -0.1278 }, permissions: ['camera', 'geolocation'] });
            const guessed = locale === 'en-GB' ? 'gb-eng' : 'us';

            test('asks about England and says what its rules leave out', async ({ page }) => {
                await open(page, 'phone', { settings: null });
                await expect(page.locator('.suggest')).toContainText('These are the rules for England. Scotland, Wales and Northern Ireland have their own systems.');
                expect(await region(page)).toEqual([guessed, false]);
                await shot(page, `england-${locale}`);
                await page.getByRole('button', { name: 'Use England' }).click();
                await expect(page.locator('.chip.settings')).toContainText('England');
                await expect(page.locator('.suggest')).toHaveCount(0);
                expect(await region(page)).toEqual(['gb-eng', true]);
                await page.reload();
                await expect(page.locator('.chip.settings')).toContainText('England');
                await expect(page.locator('.suggest')).toHaveCount(0);
            });

            test('another country can be chosen, also the one that is already shown', async ({ page }) => {
                await open(page, 'phone', { settings: null });
                await page.getByRole('button', { name: 'Choose another' }).click();
                await page.keyboard.press('Escape');
                await expect(page.locator('.suggest')).toBeVisible(); // nothing was answered
                await page.getByRole('button', { name: 'Choose another' }).click();
                await page.locator(`input[name="region"][value="${guessed}"]`).click();
                await page.keyboard.press('Escape');
                await expect(page.locator('.suggest')).toHaveCount(0);
                expect(await region(page)).toEqual([guessed, true]);
            });

            test('"Use my location" asks the same question', async ({ page }) => {
                await open(page, 'phone');
                await openSettings(page);
                await page.getByRole('button', { name: 'Use my location' }).click();
                await expect(page.locator('.status').first()).toContainText('Scotland, Wales and Northern Ireland have their own systems.');
                expect(await region(page)).toEqual(['de', true]);
                await page.getByRole('button', { name: 'Use England' }).click();
                await expect(page.locator('.status').first()).toContainText('Region set to England.');
                expect(await region(page)).toEqual(['gb-eng', true]);
            });
        });
    }

    test.describe('a British phone without a known time zone', () => {
        test.use({ timezoneId: 'UTC', locale: 'en-GB' });
        test('is asked too', async ({ page }) => {
            await open(page, 'phone', { settings: null });
            await expect(page.locator('.suggest')).toContainText('These are the rules for England.');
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

test.describe('list of countries', () => {
    const shown = page => page.locator('input[name="region"]').evaluateAll(all => all.map(input => input.value));

    test('starts with the chosen one, and stays in place while choosing', async ({ page }) => {
        await open(page, 'phone', { settings: { language: 'en', region: 'se' } });
        await openSettings(page);
        const before = await shown(page);
        expect(before.slice(0, 2)).toEqual(['se', 'au']);
        expect(before).toHaveLength(21);
        await page.getByRole('radio', { name: 'Sweden' }).focus();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('radio', { name: 'Australia' })).toBeChecked();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('radio', { name: 'Austria' })).toBeChecked();
        expect(await shown(page)).toEqual(before);
        await page.keyboard.press('Escape');
        await openSettings(page);
        expect((await shown(page))[0]).toBe('at');
    });

    test('can be filtered, without accents and in English too', async ({ page }) => {
        await open(page, 'phone', { settings: { language: 'de', region: 'de' } });
        await openSettings(page);
        const filter = page.getByRole('searchbox', { name: 'Land suchen' });
        for (const [text, ids] of [['osterr', ['at']], ['Germany', ['de']], ['  eng', ['gb-eng']], ['zz', []]]) {
            await filter.fill(text);
            await expect.poll(() => shown(page)).toEqual(ids);
        }
        await expect(page.getByText('Kein Land mit diesem Namen.')).toBeVisible();
        await filter.fill('ital');
        await page.getByRole('radio', { name: 'Italien' }).check();
        await expect(page.locator('.chip.settings')).toContainText('Italien');
        await shot(page, 'filter');
    });
});

test.describe('Spanish, French and Dutch', () => {
    for (const [locale, timezoneId, region, question, note] of [
        ['es-ES', 'Europe/Madrid', 'es', null, 'Traducción automática.'],
        ['fr-FR', 'Europe/Paris', 'fr', null, 'Traduction automatique.'],
        ['nl-BE', 'Europe/Brussels', 'be', null, 'Automatisch vertaald.'],
        ['es-419', 'UTC', 'us', '¿En qué país estás?', 'Traducción automática.']
    ]) {
        test.describe(locale, () => {
            test.use({ locale, timezoneId });

            test('starts in the language, says it is machine translated and offers English', async ({ page }) => {
                await open(page, 'phone', { settings: null });
                expect(await page.evaluate(() => window.EasyBin.store.settings().region)).toBe(region);
                if (question) await expect(page.locator('.suggest')).toContainText(question);
                else await expect(page.locator('.suggest')).toHaveCount(0);
                await openSettings(page);
                await expect(page.locator('.machine')).toContainText(note);
                await page.getByRole('button', { name: 'English', exact: true }).click();
                await expect(page.locator('.machine')).toHaveCount(0);
                await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
            });
        });
    }

    test('the search says so when only the English words could be loaded', async ({ browser, baseURL }) => {
        const context = await browser.newContext({ baseURL, permissions: ['camera'], serviceWorkers: 'block' }); // the worker would have a copy
        const page = await context.newPage();
        await page.route('**/search/names/*.json', route => route.abort());
        await open(page, 'phone', { settings: { language: 'fr', region: 'fr' } });
        await page.getByRole('button', { name: 'Chercher par nom' }).first().click();
        await expect(page.getByText('ne connaît pour l’instant que des mots anglais')).toBeVisible();
        await context.close();
    });
});

test.describe('Nordic languages, Polish, Turkish and Ukrainian', () => {
    for (const [locale, timezoneId, region, question, note] of [
        ['sv-SE', 'Europe/Stockholm', 'se', null, 'Maskinöversatt.'],
        ['nb-NO', 'Europe/Oslo', 'no', null, 'Maskinoversatt.'],
        ['da-DK', 'Europe/Copenhagen', 'dk', null, 'Maskinoversat.'],
        ['pl-PL', 'Europe/Warsaw', 'us', 'Wygląda na to, że jesteś tutaj: Polska.', 'Tłumaczenie maszynowe.'],
        ['tr-TR', 'Europe/Istanbul', 'us', 'Görünüşe göre buradasınız: Türkiye.', 'Makine çevirisi.'],
        ['uk-UA', 'UTC', 'us', 'У якій ви країні?', 'Машинний переклад.']
    ]) {
        test.describe(locale, () => {
            test.use({ locale, timezoneId });

            test('starts in the language, says it is machine translated and offers English', async ({ page }) => {
                await open(page, 'phone', { settings: null });
                expect(await page.evaluate(() => window.EasyBin.store.settings().region)).toBe(region);
                if (question) await expect(page.locator('.suggest')).toContainText(question);
                else await expect(page.locator('.suggest')).toHaveCount(0);
                await openSettings(page);
                await expect(page.locator('.machine')).toContainText(note);
                await page.getByRole('button', { name: 'English', exact: true }).click();
                await expect(page.locator('.machine')).toHaveCount(0);
                await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
            });
        });
    }

    for (const [language, region] of [['sv', 'se'], ['nb', 'no'], ['da', 'dk'], ['pl', 'de'], ['tr', 'de'], ['uk', 'it']]) {
        for (const width of [320, 360]) {
            test(`nothing runs out of the screen in ${language} at ${width}px`, async ({ page }) => {
                await open(page, 'phone', { settings: { language, region }, items: [item('AA battery', 'battery')] });
                await page.setViewportSize({ width, height: width === 320 ? 568 : 740 });
                // Nothing wider than the screen, and no button or heading with cut off text.
                const fits = async name => {
                    await shot(page, `${language}-${width}-${name}`);
                    const wide = await page.evaluate(() => [...document.querySelectorAll('button, h1, h2, .binname, .chip, label, legend, .row-link')]
                        .filter(el => el.offsetParent && !el.closest('.sr') && !el.matches('.sr') && (el.getBoundingClientRect().right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1))
                        .map(el => `${el.className} ${el.textContent.trim().slice(0, 60)}`));
                    expect([name, wide]).toEqual([name, []]);
                };
                await fits('start');
                await scan(page);
                await fits('answer');
                const word = key => page.evaluate(([key, language]) => window.EasyBin.i18n.t(key, {}, language), [key, language]);
                await page.getByRole('button', { name: await word('phone.close') }).click();
                await openSettings(page);
                await fits('settings');
                await page.getByRole('button', { name: await word('phone.reminders') }).click();
                await expect(page.locator('.reminders')).toBeVisible();
                await fits('reminders');
                await page.keyboard.press('Escape'); // back to the settings
                await expect(page.locator('.reminders')).toHaveCount(0);
                await page.keyboard.press('Escape');
                await expect(page.locator('dialog')).toHaveCount(0);
                await page.getByRole('button', { name: await word('phone.history') }).first().click();
                await expect(page.locator('dialog')).toBeVisible();
                await fits('history');
                await page.keyboard.press('Escape');
                await page.getByRole('button', { name: await word('phone.search') }).first().click();
                const box = page.getByRole('searchbox', { name: await word('phone.searchLabel') });
                await box.fill((await word('phone.searchExample')).split(', ')[0]);
                await expect(page.locator('.hit').first()).toBeVisible();
                await fits('search');
            });
        }
    }
});
