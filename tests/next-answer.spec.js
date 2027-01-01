/* What can be done with an answer, on the phone and on the desktop. The AI is always mocked. */
const { test, expect } = require('@playwright/test');

const SHOTS = process.env.SHOTS_DIR;
const item = (name, category, more = {}) => ({ name, category, confidence: 0.95, contaminated: false, deposit: false, ...more });
const BOTTLE = item('Wine bottle', 'glass');

async function open(page, view, { language = 'en', region = 'de', items = [BOTTLE], config = {} } = {}) {
    const calls = [];
    await page.route('https://llm.endemicmedia.com/**', route => {
        calls.push(route.request().postDataJSON());
        return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn' }) });
    });
    await page.addInitScript(values => {
        if (!localStorage.getItem('easybin-next-settings')) localStorage.setItem('easybin-next-settings', JSON.stringify(values));
    }, { language, region, installHintDismissed: true });
    await page.addInitScript(config => {
        let real;
        Object.defineProperty(window, 'AppConfig', { get: () => real, set: value => { real = Object.assign(value, config); } });
    }, config);
    if (view === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/next/index.html?mode=${view}`);
    return calls;
}

async function scan(page) {
    const button = page.locator('.shutter, .check');
    await expect(button).toBeEnabled();
    await button.click();
    await expect(page.locator('.binname')).toBeVisible();
}
const button = (page, name) => page.locator('.card').getByRole('button', { name, exact: true });
const figures = page => page.evaluate(() => window.Impact.load());
const PIZZA = item('Greasy pizza box', 'cardboard', { contaminated: true });
const kept = page => page.evaluate(() => window.EasyBin.history.read());

for (const view of ['phone', 'desktop']) {
    test.describe(view, () => {
        for (const [reply, bin, kg] of [['Yes', 'Yellow bin / bag (packaging)', 0.04], ['No', 'Residual waste', 0]]) {
            test(`dirt seen by the AI is asked about: ${reply}`, async ({ page }) => {
                const calls = await open(page, view, { items: [item('Yoghurt tub', 'plastic', { contaminated: true })] });
                await scan(page);
                await expect(page.locator('.binname')).toHaveText('Yellow bin / bag (packaging)');
                await expect(page.locator('.dirt')).toContainText('Is it empty, with no leftovers in it?');
                await expect(page.locator('.dirt')).toBeInViewport({ ratio: 1 });
                await expect(page.getByText('Is this right?')).toHaveCount(0); // one question at a time
                if (SHOTS) await page.screenshot({ path: `${SHOTS}/answer-${view}-dirt.png` });
                await button(page, reply).click();
                await expect(page.locator('.binname')).toHaveText(bin);
                await expect(page.locator('.dirt')).toHaveCount(0);
                await expect(page.getByText('Is this right?')).toBeVisible();
                if (view === 'desktop') await expect(page.locator('.bin.is-target .bin-name')).toHaveText(bin);
                if (SHOTS) await page.screenshot({ path: `${SHOTS}/answer-${view}-dirt-${reply}.png` });
                expect(await figures(page)).toMatchObject({ items: 1, co2Kg: kg, confirmed: 0, rejected: 0 });
                expect((await kept(page))[0].items[0].dirty).toBe(reply === 'No');
                expect(calls).toHaveLength(1);
            });
        }

        test('correcting a spray can to metal still asks whether it is empty', async ({ page }) => {
            await open(page, view, { items: [item('Spray can', 'metal', { kind: 'aerosol' })] });
            await scan(page);
            await expect(page.locator('.binname')).toHaveText('Hazardous waste collection');
            await button(page, 'Yes').click(); // "Is it completely empty?"
            await expect(page.locator('.binname')).toHaveText('Yellow bin / bag (packaging)');
            await button(page, 'No').click(); // "Is this right?"
            await button(page, 'Can or metal').click();
            await expect(page.locator('.binname')).toHaveText('Yellow bin / bag (packaging)');
            await open(page, view, { items: [item('Bleach', 'plastic', { kind: 'cleaner' })] });
            await scan(page);
            await button(page, 'No').click(); // not empty: stays hazardous, even after correcting the material
            await button(page, 'No').click();
            await button(page, 'Can or metal').click();
            await expect(page.locator('.binname')).toHaveText('Hazardous waste collection');
        });

        test('Switzerland takes even an empty spray can as hazardous waste: no question, no household bin', async ({ page }) => {
            await open(page, view, { region: 'ch', items: [item('Deodorant can', 'metal', { kind: 'aerosol', contaminated: true })] });
            await scan(page);
            await expect(page.locator('.binname')).toHaveText('Hazardous waste collection');
            await expect(page.locator('.dirt')).toHaveCount(0);
            await expect(page.locator('.source a')).toHaveAttribute('href', /swissrecycle.*sonderabfall/);
            expect(await figures(page)).toMatchObject({ items: 1, co2Kg: 0 });
            await button(page, 'No').click(); // "Is this right?"
            await button(page, 'Can or metal').click();
            await expect(page.locator('.binname')).toHaveText('Hazardous waste collection');
            await expect(page.locator('.dirt')).toHaveCount(0);
            expect(await figures(page)).toMatchObject({ co2Kg: 0 });
        });

        for (const [region, bin, condition] of [['ch', 'Hazardous waste collection', 0], ['de', 'Yellow bin / bag (packaging)', 1]]) {
            test(`an empty spray can found by name in ${region}: "only if empty" shows only where that matters`, async ({ page }) => {
                await open(page, view, { region });
                await page.getByRole('button', { name: 'Search by name' }).click();
                await page.getByRole('searchbox').fill('empty spray can');
                await page.keyboard.press('Enter');
                await expect(page.locator('.binname')).toHaveText(bin);
                await expect(page.locator('.careful')).toHaveCount(condition);
                await expect(page.getByText('Only if it is completely empty')).toHaveCount(condition);
            });
        }

        test('a greasy pizza box is recycled in the US, and a correction forgets that rule', async ({ page }) => {
            await open(page, view, { region: 'us', items: [PIZZA] });
            await scan(page);
            await expect(page.locator('.binname')).toHaveText('Recycling bin');
            await expect(page.locator('.steps')).toContainText('Grease is fine');
            await expect(page.locator('.dirt')).toHaveCount(0);
            await button(page, 'No').click();
            await button(page, 'Other waste').click();
            await expect(page.locator('.binname')).toHaveText('Trash');
        });

        test('a new country: chosen by hand, printed bin names, sources, and "ask locally" where there is no rule', async ({ page }) => {
            await open(page, view, { items: [item('Bottle', 'plastic'), item('Paint', 'hazardous'), item('Vase', 'residual')] });
            await page.locator('.chip.settings').click();
            await expect(page.locator('input[name="region"]')).toHaveCount(21);
            await page.getByRole('radio', { name: 'Belgium' }).check();
            await expect(page.locator('.trust')).toContainText('Rules may differ by town. Checked');
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/answer-${view}-countries.png` });
            await page.keyboard.press('Escape');
            await scan(page);
            await page.locator('.several .pill', { hasText: 'Bottle' }).click(); // the paint comes first
            await expect(page.locator('.printed')).toHaveText('On the bin: PMD');
            await expect(page.locator('.source a')).toHaveAttribute('href', /^https:/);
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/answer-${view}-belgium.png` });
            await page.locator('.several .pill', { hasText: 'Paint' }).click();
            await expect(page.locator('.binname')).toHaveText('Ask locally');
            await expect(page.locator('.lead')).not.toContainText(/Goes in|Take it to/);
            await expect(page.locator('.steps')).toContainText('Never put it in a household bin.');
            await expect(page.locator('.source')).toHaveCount(0);
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/answer-${view}-ask.png` });
        });

        test('share sheet gets the answer and a clean link', async ({ page }) => {
            await page.addInitScript(() => { navigator.share = async data => { window.shared = data; }; });
            await open(page, view);
            await scan(page);
            await button(page, 'Share').click();
            await expect.poll(() => page.evaluate(() => window.shared)).toMatchObject({
                text: 'Wine bottle → Glass container (Germany).', url: new URL('/next/', page.url()).href
            });
            await expect(page.locator('.card .status')).toHaveText('');
        });

        test('without a share sheet it copies, and shows the text if that fails', async ({ page }) => {
            await page.addInitScript(() => {
                Object.defineProperty(navigator, 'share', { value: undefined });
                Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => {
                    if (window.blocked) throw new Error('no');
                    window.copied = text;
                } } });
            });
            await open(page, view);
            await scan(page);
            await button(page, 'Share').click();
            await expect(page.locator('.card .status')).toContainText('Copied');
            expect(await page.evaluate(() => window.copied)).toBe(`Wine bottle → Glass container (Germany). ${new URL('/next/', page.url()).href}`);
            await page.evaluate(() => { window.blocked = true; });
            await button(page, 'Share').click();
            await expect(page.locator('.card .address')).toContainText('Wine bottle → Glass container');
        });

        test('local rules opens a search in the user\'s words, in a new tab', async ({ page }) => {
            await open(page, view, { language: 'de' });
            await scan(page);
            const link = page.getByRole('link', { name: 'Regeln vor Ort' });
            expect(new URL(await link.getAttribute('href')).searchParams.get('q')).toBe('Wine bottle richtig entsorgen Deutschland');
            await expect(link).toHaveAttribute('target', '_blank');
            await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        });

        test('Yes is noted once and still there in the history', async ({ page }) => {
            await open(page, view);
            await scan(page);
            await button(page, 'Yes').click();
            await expect(page.locator('.rated')).toHaveText('Thanks. Noted on this device.');
            await expect(page.locator('.card')).toBeFocused();
            expect(await figures(page)).toMatchObject({ items: 1, confirmed: 1, rejected: 0 });
            await page.keyboard.press('Escape');
            await page.getByRole('button', { name: 'History' }).click();
            await page.locator('dialog .entry').click();
            await expect(page.locator('.rated')).toBeVisible();
            await expect(button(page, 'Yes')).toHaveCount(0);
        });

        test('No: the user says what it is and gets the right bin without a scan', async ({ page }) => {
            const calls = await open(page, view, { items: [BOTTLE, item('Can', 'metal')] });
            await scan(page);
            expect((await figures(page)).co2Kg).toBe(0.19);
            await button(page, 'No').click();
            await expect(page.locator('.picks button')).toHaveCount(15);
            await expect(page.locator('.picks button').nth(3)).toBeInViewport();
            expect(await page.locator('.phone').evaluate(e => e.scrollTop)).toBe(0);
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/answer-${view}-picking.png` });
            await button(page, 'Drink carton').click();
            await expect(page.locator('.binname')).toHaveText('Yellow bin / bag (packaging)');
            await expect(page.locator('.what b')).toHaveText('Drink carton');
            await expect(page.locator('.rated')).toHaveText('Corrected by you, also in the history.');
            await expect(page.locator('.sure')).toHaveCount(0);
            if (view === 'desktop') await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'de-packaging');
            await expect(page.locator('.freeze')).toBeVisible();
            expect(calls).toHaveLength(1);
            expect(await figures(page)).toMatchObject({ items: 2, co2Kg: 0.18, confirmed: 0, rejected: 1 });
            expect((await kept(page))[0].items.map(i => i.category)).toEqual(['carton', 'metal']);

            // The other item of the picture has its own verdict.
            await page.locator('.several .pill', { hasText: 'Can' }).click();
            await expect(button(page, 'Yes')).toBeVisible();
        });
    });
}

test('a deposit bottle can only be chosen in Germany; not knowing changes nothing', async ({ page }) => {
    await open(page, 'phone');
    await scan(page);
    await button(page, 'No').click();
    await button(page, 'Deposit bottle or can').click();
    await expect(page.locator('.binname')).toHaveText('Deposit return (Pfand)');
    await page.evaluate(() => window.EasyBin.store.save({ region: 'us' }));
    await page.reload();
    await scan(page);
    await button(page, 'No').click();
    await expect(button(page, 'Deposit bottle or can')).toHaveCount(0);
    await button(page, 'I don’t know').click();
    await expect(page.locator('.binname')).toHaveText('Recycling bin');
    await expect(page.locator('.rated')).toHaveText('Noted. Better check the local rules.');
});

test('the reason is shown when there is one', async ({ page }) => {
    await open(page, 'phone', { items: [{ ...BOTTLE, why: 'green glass with a long neck' }, item('Can', 'metal')] });
    await scan(page);
    await expect(page.locator('.why')).toHaveText('green glass with a long neck');
    await page.locator('.several .pill', { hasText: 'Can' }).click();
    await expect(page.locator('.why')).toHaveCount(0);
});

test('an unknown item offers none of this', async ({ page }) => {
    await open(page, 'phone', { items: [item('', 'unknown', { confidence: 0 })] });
    await scan(page);
    await expect(page.locator('.verdict, .actions')).toHaveCount(0);
});

test('the milestones follow the totals', async ({ page }) => {
    await page.addInitScript(() => {
        if (!localStorage.getItem('easybin-impact-v1')) localStorage.setItem('easybin-impact-v1', JSON.stringify({ items: 99, co2Kg: 5, confirmed: 0, rejected: 0, streak: 7, lastDay: null }));
    });
    await open(page, 'phone');
    await scan(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'History' }).click();
    await expect(page.locator('.milestones .reached')).toHaveText([/First item/, /10 items/, /100 items/]);
});

/* Every language, both views and the small phone: the answer fits and nothing is cut off sideways. */
for (const language of ['en', 'de', 'it', 'pt']) {
    for (const [view, width, height] of [['phone', 360, 640], ['phone', 390, 844], ['desktop', 1280, 800]]) {
        test(`answer in ${language} at ${width}x${height}`, async ({ page }) => {
            await open(page, view, { language, items: [item('Joghurtbecher mit Deckel', 'plastic', { contaminated: true, why: 'Fester Kunststoffbecher mit Aludeckel und aufgedrucktem Etikett.' })] });
            await page.setViewportSize({ width, height });
            await scan(page);
            const check = async name => {
                const bad = await page.evaluate(() => {
                    const inner = [...document.querySelectorAll('.card button, .card a, .card p, .card li')];
                    const card = document.querySelector('.card').getBoundingClientRect();
                    return inner.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > card.right + 1
                        || (e.matches('button, a') && e.getBoundingClientRect().height < 43.9)).map(e => e.textContent);
                });
                expect(bad, name).toEqual([]);
                if (SHOTS) await page.screenshot({ path: `${SHOTS}/answer-${width}-${language}-${name}.png` });
            };
            await expect(page.locator('.steps li').first()).toBeInViewport();
            expect(await page.locator('.phone').evaluate(e => e.scrollTop)).toBe(0); // also while the card slides in
            await check('top');
            await page.locator('.dirt button').first().click();
            await page.locator('.card .scroll').evaluate(e => { e.scrollTop = e.scrollHeight; });
            await expect(page.locator('.actions')).toBeInViewport();
            await check('end');
            await page.locator('.verdict button').nth(1).click();
            await check('picking');
        });
    }
}

test.describe('subscription', () => {
    const config = { UPGRADE_URL: 'https://buy.test/link', PORTAL_URL: 'https://buy.test/portal', SCAN_ENDPOINT: 'https://llm.endemicmedia.com/v1/messages', FREE_SCANS_PER_DAY: 1 };
    const openSettings = page => page.locator('.chip.settings').click();

    test('is not mentioned while there is nothing to buy, and no key is sent', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('easybin-license', 'OLD'));
        await open(page, 'phone', { config: { FREE_SCANS_PER_DAY: 1 } });
        const sent = page.waitForRequest(/v1\/messages/);
        await scan(page);
        expect((await sent).headers()['x-license-key']).toBeUndefined();
        await page.keyboard.press('Escape');
        await expect(page.locator('.quota')).toContainText('0 left');
        await page.locator('.shutter').click();
        await expect(page.locator('.problem')).toBeVisible();
        await expect(page.getByText('Unlimited scans')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await openSettings(page);
        await expect(page.getByText('Unlimited scans')).toHaveCount(0);
    });

    for (const view of ['phone', 'desktop']) {
        test(`${view}: from the limit card to unlimited scans`, async ({ page }) => {
            await open(page, view, { config });
            let status = 'invalid';
            await page.route('https://llm.endemicmedia.com/v1/license', route => route.fulfill({
                contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify({ status }) }));
            await scan(page);
            await page.keyboard.press('Escape');
            await page.locator('.shutter, .check').click();
            await page.locator('.problem').getByRole('button', { name: 'Unlimited scans' }).click();
            const dialog = page.getByRole('dialog', { name: 'Unlimited scans' });
            await expect(dialog.getByRole('link', { name: 'Subscribe' })).toHaveAttribute('href', config.UPGRADE_URL);
            await expect(dialog.getByRole('link', { name: 'Manage subscription' })).toHaveAttribute('href', config.PORTAL_URL);
            await dialog.getByLabel('Subscription key').fill(' K1 ');
            await dialog.getByRole('button', { name: 'Activate' }).click();
            await expect(dialog.getByRole('status')).toContainText('not valid');
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/upgrade-${view}.png` });
            status = 'active';
            await dialog.getByRole('button', { name: 'Activate' }).click();
            await expect(dialog.getByRole('status')).toContainText('Scans are unlimited');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await expect(page.locator('.quota')).toHaveText('Unlimited');
            const sent = page.waitForRequest(/v1\/messages/);
            await scan(page);
            expect((await sent).headers()['x-license-key']).toBe('K1');

            await page.keyboard.press('Escape');
            await openSettings(page);
            await page.getByRole('button', { name: /^Unlimited scans/ }).click();
            await dialog.getByRole('button', { name: 'Remove key' }).click();
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await expect(page.locator('.quota')).toContainText('0 left');
        });
    }
});

/* Small screens: the question decides the bin, so it must be seen without scrolling. */
for (const [width, height] of [[320, 568], [740, 360]]) {
    for (const language of ['en', 'de', 'it', 'pt']) {
        for (const [name, items] of [['one', 1], ['several', 2]]) {
            test(`the question is in view at ${width}x${height} in ${language}, ${name}`, async ({ page }) => {
                await open(page, 'phone', { language, items: [item('Joghurtbecher mit Deckel', 'plastic', { contaminated: true, why: 'Fester Kunststoffbecher mit Aludeckel und aufgedrucktem Etikett.' }), item('Dose', 'metal')].slice(0, items) });
                await page.setViewportSize({ width, height });
                await scan(page);
                await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished)));
                if (SHOTS) await page.screenshot({ path: `${SHOTS}/w1b-small-${width}-${language}-${name}.png` });
                await expect(page.locator('.dirt')).toBeInViewport({ ratio: 1 });
                for (const button of await page.locator('.dirt button').all()) await expect(button).toBeInViewport({ ratio: 1 });
                expect(await page.evaluate(() => {
                    const question = document.querySelector('.dirt').getBoundingClientRect();
                    return [question.bottom <= document.querySelector('.card footer').getBoundingClientRect().top + 1,
                        question.top < document.querySelector('.steps').getBoundingClientRect().top,
                        document.querySelector('.card .scroll').scrollTop, document.querySelector('.phone').scrollWidth <= innerWidth];
                })).toEqual([true, true, 0, true]);
            });
        }
    }
}
