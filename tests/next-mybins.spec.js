/* "My bins": the user's own rules, where the town sorts differently. The AI is always mocked. */
const { test, expect } = require('@playwright/test');

const SHOTS = process.env.SHOTS_DIR;
const item = (name, category, more = {}) => ({ name, category, confidence: 0.95, contaminated: false, deposit: false, ...more });
const CAN = item('Tin can', 'metal');

async function open(page, view = 'phone', { language = 'en', region = 'it', items = [CAN], mine } = {}) {
    await page.route('https://llm.endemicmedia.com/**', route => route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn' }) }));
    await page.addInitScript(({ settings, mine }) => {
        if (localStorage.getItem('easybin-next-settings')) return;
        localStorage.setItem('easybin-next-settings', JSON.stringify(settings));
        if (mine) localStorage.setItem('easybin-next-bins', JSON.stringify(mine));
    }, { settings: { language, region, installHintDismissed: true }, mine });
    if (view === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/next/index.html?mode=${view}`);
    await expect(page.locator('.shutter, .check')).toBeEnabled();
}

async function scan(page) {
    await page.locator('.shutter, .check').click();
    await expect(page.locator('.binname')).toBeVisible();
}
const binName = page => page.locator('.binname');
const dialog = page => page.getByRole('dialog', { name: 'My bins' });
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('easybin-next-bins') || '{}'));
async function openFromSettings(page) {
    await page.locator('.chip.settings').click();
    await page.getByRole('button', { name: /^My bins/ }).click();
    await expect(dialog(page)).toBeVisible();
}

for (const view of ['phone', 'desktop']) {
    test(`${view}: Italy, metal goes with glass, in the scan, the search, the history and after a reload`, async ({ page }) => {
        await open(page, view);
        await openFromSettings(page);
        await expect(dialog(page)).toContainText('You have changed nothing yet.');
        await dialog(page).getByLabel('Can or metal').selectOption({ label: 'Glass' });
        await expect(dialog(page)).toContainText('Saved on this device.');
        await expect(dialog(page)).toContainText('Your own rule');
        expect(await saved(page)).toEqual({ it: { metal: 'glass' } });
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/mine-${view}.png` });
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: /^My bins/ })).toBeFocused();
        await page.keyboard.press('Escape');

        await page.reload();
        await expect(page.locator('.shutter, .check')).toBeEnabled();
        await scan(page);
        await expect(binName(page)).toHaveText('Glass');
        await expect(page.locator('.answer .own')).toHaveText('Your own rule');
        await expect(page.locator('.answer .source')).toHaveCount(0);
        if (view === 'desktop') await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'it-glass');
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/mine-${view}-answer.png` });
        await page.keyboard.press('Escape');

        await page.getByRole('button', { name: 'History' }).click();
        await expect(page.locator('dialog .thing')).toHaveText(['Tin canGlass']);
        await page.keyboard.press('Escape');

        await page.getByRole('button', { name: 'Search by name' }).click();
        await page.getByRole('searchbox').fill('tin can');
        await expect(page.locator('.hit').first()).toContainText('Glass');
        await page.keyboard.press('Enter');
        await expect(binName(page)).toHaveText('Glass');
    });
}

test('from an answer: starts at its row, changes the answer at once, and gives the focus back', async ({ page }) => {
    await open(page);
    await scan(page);
    await expect(binName(page)).toHaveText('Plastic and metal');
    await page.getByRole('button', { name: 'Different in my town?' }).click();
    await expect(dialog(page).getByLabel('Can or metal')).toBeFocused();
    await dialog(page).getByLabel('Can or metal').selectOption({ label: 'Glass' });
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(binName(page)).toHaveText('Glass');
    await expect(page.getByRole('button', { name: 'Different in my town?' })).toBeFocused();
});

test('nothing dangerous can be moved, and nothing can be sent to its drop-off points', async ({ page }) => {
    for (const [region, mine] of [['it', { it: { battery: 'residual', electronics: 'paper', hazardous: 'organic' } }], ['gb-eng', undefined]]) {
        await page.evaluate(() => localStorage.clear()).catch(() => {}); // no page yet the first time
        await open(page, 'phone', { region, mine, items: [item('AA battery', 'battery')] });
        await page.evaluate(region => window.EasyBin.store.save({ region }), region);
        await page.reload();
        await scan(page);
        await expect(binName(page)).toContainText(/Battery/);
        await expect(page.getByRole('button', { name: 'Different in my town?' })).toHaveCount(0);
        await page.keyboard.press('Escape');
        await openFromSettings(page);
        const rows = await dialog(page).locator('select').evaluateAll(all => all.map(select => select.id.slice(5)));
        expect(rows).toEqual(['paper', 'cardboard', 'glass', 'plastic', 'wrapper', 'metal', 'carton', 'organic', 'textile', 'residual']);
        const bins = await dialog(page).locator('option').evaluateAll(all => [...new Set(all.map(option => option.value))]);
        for (const bin of ['battery', 'electronics', 'hazardous', 'weee']) expect(bins).not.toContain(bin);
        await expect(dialog(page)).toContainText('Batteries, electrical items and chemicals cannot be changed');
    }
});

test('a category without a national rule can be given a bin', async ({ page }) => {
    await open(page, 'phone', { region: 'gb-eng', items: [item('Crisp bag', 'wrapper')] });
    await scan(page);
    await expect(binName(page)).toHaveText('Ask locally');
    await page.getByRole('button', { name: 'Different in my town?' }).click();
    await expect(dialog(page).locator('#mine-wrapper option').first()).toHaveText('Ask locally (as usual)');
    await dialog(page).locator('#mine-wrapper').selectOption({ label: 'Residual waste' });
    await page.keyboard.press('Escape');
    await expect(binName(page)).toHaveText('Residual waste');
    await expect(page.locator('.answer .own')).toBeVisible();
});

test('one row or everything can be reset', async ({ page }) => {
    await open(page, 'phone', { mine: { it: { metal: 'glass', carton: 'packaging', paper: 'residual' }, de: { metal: 'residual' } } });
    await openFromSettings(page);
    await expect(dialog(page).getByText('Your own rule')).toHaveCount(3);
    await dialog(page).getByRole('button', { name: 'Reset: Can or metal' }).click();
    await expect(dialog(page).getByLabel('Can or metal')).toBeFocused();
    await expect(dialog(page).getByLabel('Can or metal')).toHaveValue('');
    await expect(dialog(page)).toContainText('Back to the usual bin.');
    expect((await saved(page)).it).toEqual({ carton: 'packaging', paper: 'residual' });
    await dialog(page).getByLabel('Drink carton', { exact: true }).selectOption(''); // the usual bin is a reset too
    expect((await saved(page)).it).toEqual({ paper: 'residual' });
    await dialog(page).getByRole('button', { name: 'Reset all' }).click();
    await expect(dialog(page)).toContainText('You have changed nothing yet.');
    await expect(dialog(page).getByText('Your own rule')).toHaveCount(0);
    expect(await dialog(page).evaluate(element => element.contains(document.activeElement))).toBe(true);
    expect(await saved(page)).toEqual({ it: {}, de: { metal: 'residual' } }); // another country keeps its own
});

test('by keyboard alone, and offline', async ({ page, context }) => {
    await open(page);
    await page.waitForFunction(() => window.EasyBin.MyBins);
    await context.setOffline(true);
    await page.locator('.chip.settings').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /^My bins/ }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    for (let i = 0; i < 30 && await page.evaluate(() => document.activeElement.id) !== 'mine-metal'; i++) {
        await page.keyboard.press('Tab');
        // Behind the modal dialogs nothing can be reached; the browser's own controls count as the body.
        expect(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement.closest('dialog:last-of-type')))).toBe(true);
    }
    await expect(dialog(page).getByLabel('Can or metal')).toBeFocused();
    await page.keyboard.type('Glass');
    await expect.poll(() => saved(page)).toEqual({ it: { metal: 'glass' } });
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Search by name' }).click();
    await page.getByRole('searchbox').fill('tin can');
    await page.keyboard.press('Enter');
    await expect(binName(page)).toHaveText('Glass');
});

test.describe('a file that is not there', () => {
    test.use({ serviceWorkers: 'block' }); // it would answer from its copy
    test('says so when its file cannot be loaded, and works once it can', async ({ page }) => {
        await page.route('**/phone/mybins.js', route => route.abort());
        await open(page);
        await page.locator('.chip.settings').click();
        await page.getByRole('button', { name: /^My bins/ }).click();
        await expect(page.locator('dialog .status').first()).toContainText('could not be loaded');
        await page.unroute('**/phone/mybins.js');
        await page.getByRole('button', { name: /^My bins/ }).click();
        await expect(dialog(page)).toBeVisible();
    });
});

for (const language of ['en', 'de', 'it', 'pt']) {
    for (const [width, height] of [[320, 568], [360, 640], [1024, 700], [1440, 900]]) {
        test(`no overflow in ${language} at ${width}px`, async ({ page }) => {
            await open(page, width > 1000 ? 'desktop' : 'phone', { language, region: 'de', mine: { de: { metal: 'glass', wrapper: 'residual' } }, items: [CAN, item('AA', 'battery')] });
            await page.setViewportSize({ width, height });
            const look = async name => {
                await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished)));
                if (SHOTS) await page.screenshot({ path: `${SHOTS}/mine-${width}-${language}-${name}.png` });
                const bad = await page.evaluate(() => {
                    const area = [...document.querySelectorAll('dialog[open]')].pop() || document.querySelector('.card') || document.querySelector('.phone');
                    const box = area.getBoundingClientRect();
                    const inside = [...area.querySelectorAll('button, a, p, select, label, input, .thing')];
                    return [area.scrollWidth > area.clientWidth && 'wide', document.querySelector('.phone').scrollWidth > innerWidth && 'page',
                        ...inside.filter(e => e.getBoundingClientRect().right > box.right + 1 || (e.matches('button, a, select') && e.getBoundingClientRect().height < 43.9)).map(e => e.outerHTML.slice(0, 80)),
                        ...inside.filter(e => e.matches('button, select, input') && !(e.getAttribute('aria-label') || e.labels?.length || e.textContent.trim())).map(e => `no name: ${e.outerHTML.slice(0, 80)}`)].filter(Boolean);
                });
                expect(bad, name).toEqual([]);
            };
            await page.locator('.shutter, .check').click();
            await expect(binName(page)).toBeVisible();
            await look('answer');
            await page.locator('.several .pill').nth(1).click(); // the battery comes first, and it cannot be moved
            await page.locator('.differs').click();
            await expect(page.locator('.mybins select').first()).toBeVisible();
            await look('mine');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await page.locator('button[aria-haspopup="dialog"]', { has: page.locator('path[d^="M4 5v5h5"]') }).click();
            await look('history');
            await page.keyboard.press('Escape');
            await page.locator('.chip.settings').click();
            await look('settings');
        });
    }
}
