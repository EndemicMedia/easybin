/*
 * Accessibility of every screen: axe-core (no serious or critical finding, light and dark),
 * tasks by keyboard only, zoom, the device's text size, forced colours and reduced motion.
 * Chromium's fake camera and a mocked AI; no live requests. A clean run is not a test with
 * people who use assistive technology.
 */
const fs = require('fs');
const { test, expect } = require('@playwright/test');

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const AI = 'https://llm.endemicmedia.com/**';
const SHOTS = process.env.SHOTS_DIR;

const item = (name, category, more = {}) => ({ name, category, confidence: 0.95, contaminated: false, deposit: false, ...more });
const BOTTLE = item('Wine bottle', 'glass');
const SEVERAL = [item('Spray can', 'metal', { kind: 'aerosol' }), item('AA battery', 'battery'), item('Yogurt pot', 'plastic', { confidence: 0.4 })];

async function mockAI(page, reply = { items: [BOTTLE] }) {
    await page.route(AI, async route => {
        if (route.request().method() === 'OPTIONS') {
            return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
        }
        if (reply.wait) await reply.wait;
        await route.fulfill({
            status: reply.status || 200,
            contentType: 'application/json',
            headers: { 'access-control-allow-origin': '*' },
            body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ items: reply.items || [BOTTLE] }) }], stop_reason: 'end_turn' })
        });
    });
}

async function open(page, { mode = 'phone', values = { language: 'en', region: 'de' }, history } = {}) {
    await page.addInitScript(({ values, history }) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        if (values) localStorage.setItem('easybin-next-settings', JSON.stringify(values));
        if (history) localStorage.setItem('easybin-next-history', JSON.stringify(history));
    }, { values, history });
    await page.goto(`/next/?mode=${mode}`);
    await expect(page.locator(mode === 'station' ? '.station' : '.phone')).toBeVisible();
}

const shutter = page => page.getByRole('button', { name: 'Scan this item' });
const checkItem = page => page.getByRole('button', { name: 'Check item' });
/** The station takes a picture only once the camera delivers frames. */
const seeing = page => expect.poll(() => page.locator('.camera video').evaluate(video => video.readyState)).toBe(4);

// Sheets slide in; colours and places are only right once they are still.
const settled = page => page.evaluate(() => Promise.all(document.getAnimations()
    .filter(animation => animation.effect.getComputedTiming().iterations !== Infinity && animation.effect.getComputedTiming().duration < 1000)
    .map(animation => animation.finished.catch(() => {}))));

/** No serious or critical finding on what is on screen now. */
async function axe(page, name) {
    await settled(page);
    await page.evaluate(AXE);
    const found = await page.evaluate(async () => (await window.axe.run(document, { rules: { 'target-size': { enabled: true } } })).violations
        .filter(violation => ['serious', 'critical'].includes(violation.impact))
        .map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).slice(0, 5).join(' | ')}`));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${page.viewportSize().width}-${name.replace(/\W+/g, '-')}.png` });
    expect.soft(found, name).toEqual([]);
}

const closeDialog = async page => {
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
};

const entry = (id, region, items) => ({ id, at: Date.UTC(2026, 11, 30, 10), region, thumb: '', items });

for (const scheme of ['light', 'dark']) {
    test.describe(`axe, ${scheme}`, () => {
        test.use({ colorScheme: scheme });

        test('phone screens and dialogs', async ({ page }) => {
            test.slow();
            await page.setViewportSize({ width: 393, height: 780 });
            const reply = { items: SEVERAL };
            await mockAI(page, reply);
            await open(page, { history: [entry('a', 'de', [BOTTLE, item('AA battery', 'battery')]), entry('b', 'it', [BOTTLE])] });
            await expect(shutter(page)).toBeEnabled();
            await axe(page, `${scheme} phone camera`);

            let release;
            reply.wait = new Promise(resolve => { release = resolve; });
            await shutter(page).click();
            await expect(page.locator('.sweep')).toBeVisible();
            await axe(page, `${scheme} phone scanning`);
            release();
            reply.wait = null;
            await expect(page.locator('.answer')).toBeVisible();
            await axe(page, `${scheme} phone answer`);
            await page.locator('.pill', { hasText: 'Yogurt pot' }).click();
            await page.getByRole('button', { name: 'No', exact: true }).click();
            await axe(page, `${scheme} phone correction`);
            await page.getByRole('button', { name: 'Close' }).click();

            for (const [button, title] of [['Settings', 'Settings'], ['History', 'History']]) {
                await page.getByRole('button', { name: new RegExp(button) }).first().click();
                await expect(page.getByRole('dialog', { name: title })).toBeVisible();
                await axe(page, `${scheme} phone ${title}`);
                await closeDialog(page);
            }
            await page.locator('.find-open').click();
            await page.getByRole('searchbox').fill('batt');
            await expect(page.locator('.hit').first()).toBeVisible();
            await axe(page, `${scheme} phone search`);
            await page.locator('.hit').first().click();
            await axe(page, `${scheme} phone looked up`);
            await page.getByRole('button', { name: 'Close' }).click();

            await page.locator('.chip.settings').click();
            await page.locator('.mine-row').click();
            await expect(page.locator('.mybins select').first()).toBeVisible();
            await page.locator('.mybins select').first().selectOption({ index: 1 });
            await axe(page, `${scheme} phone my bins`);
            await page.keyboard.press('Escape');
            await page.getByRole('button', { name: /^Collection reminders/ }).click();
            await expect(page.locator('.reminders')).toBeVisible();
            await axe(page, `${scheme} phone reminders`);
            await page.keyboard.press('Escape'); // back to the settings
            await closeDialog(page);
            await page.locator('.privacy-link').click();
            await axe(page, `${scheme} phone privacy`);
        });

        test.describe('in London', () => {
            test.use({ locale: 'en-GB', timezoneId: 'Europe/London' });

            test('phone problems, first start and no camera', async ({ page }) => {
                await page.setViewportSize({ width: 393, height: 780 });
                await mockAI(page, { status: 500 });
                await open(page, { values: null });
                await expect(page.locator('.suggest')).toBeVisible();
                await axe(page, `${scheme} phone first start`);
                await expect(shutter(page)).toBeEnabled();
                await shutter(page).click();
                await expect(page.locator('.problem')).toBeVisible();
                await axe(page, `${scheme} phone problem`);
                await page.addInitScript(() => {
                    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
                });
                await page.reload();
                await expect(page.locator('.nocam')).toBeVisible();
                await axe(page, `${scheme} phone camera refused`);
            });
        });

        test('desktop screens', async ({ page }) => {
            await page.setViewportSize({ width: 1280, height: 800 });
            const reply = { items: SEVERAL };
            await mockAI(page, reply);
            await open(page, { mode: 'desktop' });
            const check = page.locator('.check');
            await expect(check).toBeEnabled();
            await axe(page, `${scheme} desktop start`);
            let release;
            reply.wait = new Promise(resolve => { release = resolve; });
            await check.click();
            await expect(page.locator('.waiting-card')).toBeVisible();
            await axe(page, `${scheme} desktop waiting`);
            release();
            await expect(page.locator('.answer')).toBeVisible();
            await axe(page, `${scheme} desktop answer`);
            await page.getByRole('button', { name: /History/ }).click();
            await axe(page, `${scheme} desktop history`);
            await closeDialog(page);
            await page.locator('.chip.settings').click();
            await axe(page, `${scheme} desktop settings`);
        });

        test('station screens', async ({ page }) => {
            test.slow();
            await page.setViewportSize({ width: 1280, height: 800 });
            const reply = { items: SEVERAL };
            await mockAI(page, reply);
            await open(page, { mode: 'station', values: { language: 'en', region: 'de', station: { autoCapture: false } } });
            await expect(checkItem(page)).toBeEnabled();
            await axe(page, `${scheme} station idle`);
            await page.getByRole('button', { name: 'Choose by hand' }).click();
            await axe(page, `${scheme} station quick`);
            await page.locator('.choices button[data-item="battery"]').click();
            await axe(page, `${scheme} station answer`);
            await page.reload();
            await expect(checkItem(page)).toBeEnabled();
            let release;
            reply.wait = new Promise(resolve => { release = resolve; });
            await seeing(page);
            await checkItem(page).click();
            await expect(page.locator('.station[data-screen="looking"]')).toBeVisible();
            await axe(page, `${scheme} station looking`);
            release();
            reply.wait = null;
            await expect(page.locator('.station[data-screen="answer"]')).toBeVisible();
            await axe(page, `${scheme} station answer with several things`);
            await page.keyboard.press('F2');
            await expect(page.locator('.setup')).toBeVisible();
            await axe(page, `${scheme} station setup`);
            await page.locator('input[name="pin"]').fill('1234');
            await page.getByRole('button', { name: 'Save' }).click();
            await expect(page.locator('.setup')).toHaveCount(0);
            await page.keyboard.press('F2');
            await expect(page.locator('.gate')).toBeVisible();
            await axe(page, `${scheme} station PIN`);
            await page.keyboard.press('Escape');
            reply.status = 500;
            await seeing(page);
            await checkItem(page).click();
            await expect(page.locator('.station[data-screen="failed"]')).toBeVisible();
            await axe(page, `${scheme} station failed`);
            await page.context().setOffline(true);
            await expect(page.locator('.station[data-screen="offline"]')).toBeVisible();
            await axe(page, `${scheme} station offline`);
        });
    });
}

/** Tab (or Shift+Tab) until the control has the focus; fails when it cannot be reached. */
async function tabTo(page, locator, key = 'Tab') {
    for (let i = 0; i < 80; i++) {
        if (await locator.evaluate(element => element === document.activeElement).catch(() => false)) return;
        await page.keyboard.press(key);
    }
    await expect(locator).toBeFocused();
}

test.describe('by keyboard only', () => {
    test('phone: scan, answer the question, correct, search, settings and history', async ({ page }) => {
        await page.setViewportSize({ width: 393, height: 780 });
        await mockAI(page, { items: SEVERAL });
        await open(page);
        await expect(shutter(page)).toBeEnabled();
        await tabTo(page, shutter(page));
        await page.keyboard.press('Enter');

        const card = page.locator('.answer');
        await expect(card).toBeFocused();
        // What a screen reader says on arrival: the card, where it goes, and what it is.
        await expect(card).toHaveAccessibleName('Answer');
        await expect(card).toHaveAccessibleDescription(/Take it to Hazardous waste collection Spray can/);
        await expect(page.locator('.binname')).toHaveAttribute('aria-live', 'polite');
        await tabTo(page, page.locator('.pill', { hasText: 'Yogurt pot' }));
        await page.keyboard.press('Space');
        await tabTo(page, page.getByRole('button', { name: 'No', exact: true }));
        await page.keyboard.press('Enter');
        await tabTo(page, page.getByRole('button', { name: 'Glass bottle or jar', exact: true }));
        await page.keyboard.press('Enter');
        await expect(card).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(shutter(page)).toBeFocused();

        const find = page.locator('.find-open');
        await tabTo(page, find, 'Shift+Tab');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('searchbox')).toBeFocused();
        await page.keyboard.type('newspaper');
        await page.keyboard.press('Enter');
        await expect(card).toBeFocused();
        await page.keyboard.press('Escape');

        const settings = page.locator('.chip.settings');
        await tabTo(page, settings, 'Shift+Tab');
        await page.keyboard.press('Enter');
        await tabTo(page, page.getByRole('radio', { name: 'English' }));
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('html')).toHaveAttribute('lang', 'de');
        await tabTo(page, page.locator('.mine-row'));
        await page.keyboard.press('Enter');
        await expect(page.locator('.mybins select').first()).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.mine-row')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(settings).toBeFocused();
    });

    test('station: check an item, keep the answer, choose by hand, set up and leave', async ({ page }) => {
        test.slow();
        await page.setViewportSize({ width: 1280, height: 800 });
        await mockAI(page, { items: SEVERAL });
        await open(page, { mode: 'station', values: { language: 'en', region: 'de', station: { autoCapture: false } } });
        await expect(checkItem(page)).toBeEnabled();
        await seeing(page);
        await tabTo(page, checkItem(page));
        await page.keyboard.press('Enter');
        const screen = page.locator('.station');
        await expect(screen).toHaveAttribute('data-screen', 'answer');
        const said = page.locator('.station > .sr[role="status"]');
        await expect(said).toContainText('Never');
        // A held key keeps the answer, as a finger on the screen does.
        await page.keyboard.down('Space');
        await expect(page.locator('.countdown')).toHaveClass(/paused/);
        await page.keyboard.up('Space');
        await expect(page.locator('.countdown')).not.toHaveClass(/paused/);

        await page.reload();
        await expect(checkItem(page)).toBeEnabled();
        await tabTo(page, page.getByRole('button', { name: 'Choose by hand' }));
        await page.keyboard.press('Enter');
        await tabTo(page, page.locator('.choices button[data-item="newspaper"]'));
        await page.keyboard.press('Enter');
        await expect(screen).toHaveAttribute('data-screen', 'answer');

        await page.keyboard.press('F2');
        await tabTo(page, page.locator('input[name="pin"]'));
        await page.keyboard.type('4821');
        await page.keyboard.press('Enter');
        await expect(page.locator('.setup')).toHaveCount(0);
        await page.keyboard.press('F2');
        await expect(page.locator('.gate input')).toBeFocused();
        await page.keyboard.type('4821');
        await page.keyboard.press('Enter');
        await tabTo(page, page.getByRole('button', { name: 'Cancel' }));
        await page.keyboard.press('Enter');
        await expect(page.locator('.setup')).toHaveCount(0);
    });
});

/** Nothing runs out to the side, and every visible control can be brought into view and hit. */
async function reachable(page, name) {
    await settled(page);
    const problems = await page.evaluate(() => {
        const out = [];
        const label = element => `${element.tagName} "${(element.getAttribute('aria-label') || element.textContent || element.name).trim().slice(0, 30)}"`;
        const scope = document.querySelector('dialog[open], .setup, .answer') || document.body;
        for (const element of scope.querySelectorAll('button, a[href], select, input:not([type="radio"], [type="checkbox"])')) {
            if (!element.getClientRects().length || element.disabled || element.hidden) continue;
            // The other things of an answer may scroll sideways in their own row.
            if (element.closest('.several')) continue;
            element.scrollIntoView({ block: 'center' });
            const box = element.getBoundingClientRect();
            if (box.left < -1 || box.right > innerWidth + 1) out.push(`${label(element)} outside the side`);
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            if (!hit || !(element === hit || element.contains(hit) || hit.contains(element))) out.push(`${label(element)} covered by ${hit && hit.className}`);
        }
        return out;
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, '-')}.png` });
    expect.soft(problems, name).toEqual([]);
}

// 400% and 200% zoom of a 1280 px window, and the device's text size doubled.
const SIZES = [['zoom 400', 320, 256, 16], ['zoom 200', 640, 360, 16], ['large text', 393, 780, 32], ['large text small phone', 320, 568, 32]];

for (const [size, width, height, font] of SIZES) {
    test.describe(size, () => {
        test.beforeEach(async ({ page }) => {
            await page.setViewportSize({ width, height });
            const browser = await page.context().newCDPSession(page);
            await browser.send('Page.enable');
            await browser.send('Page.setFontSizes', { fontSizes: { standard: font } });
        });

        test('phone', async ({ page }) => {
            await mockAI(page, { items: SEVERAL });
            await open(page, { values: { language: 'de', region: 'de' } });
            const scan = page.locator('.shutter');
            await expect(scan).toBeEnabled();
            expect(await page.locator('.chip.settings').evaluate(chip => parseFloat(getComputedStyle(chip).fontSize))).toBe(font * 15 / 16);
            await reachable(page, `${size} camera`);
            await scan.click();
            await expect(page.locator('.answer')).toBeVisible();
            await reachable(page, `${size} answer`);
            await page.keyboard.press('Escape');
            await page.locator('.chip.settings').click();
            await reachable(page, `${size} settings`);
        });

        test('station', async ({ page }) => {
            await mockAI(page, { items: SEVERAL });
            await open(page, { mode: 'station', values: { language: 'de', region: 'de', station: { autoCapture: false } } });
            await expect(page.locator('.check-button')).toBeEnabled();
            // Below this width the station is one column that scrolls; above it, it is a sign on a screen.
            if (width / font <= 30) await reachable(page, `${size} station`);
            await page.keyboard.press('F2');
            await expect(page.locator('.setup')).toBeVisible();
            await reachable(page, `${size} station setup`);
        });
    });
}

test.describe('forced colours and reduced motion', () => {
    test('the chosen choice and the switch stay visible in forced colours', async ({ page }) => {
        await page.setViewportSize({ width: 393, height: 780 });
        await page.emulateMedia({ forcedColors: 'active' });
        await mockAI(page);
        await open(page);
        await page.locator('.chip.settings').click();
        const outline = name => page.getByRole('radio', { name }).evaluate(input => getComputedStyle(input.nextElementSibling).outlineStyle);
        expect(await outline('English')).toBe('solid');
        expect(await outline('Deutsch')).toBe('none');
    });

    test('nothing moves when motion is reduced', async ({ page }) => {
        await page.setViewportSize({ width: 393, height: 780 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const moving = () => page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length);
        let release;
        await mockAI(page, { wait: new Promise(resolve => { release = resolve; }) });
        await open(page);
        await shutter(page).click();
        await expect(page.locator('.sweep')).toBeVisible();
        expect(await moving()).toBe(0);
        // Without the automatic capture, which the fake camera could trigger first.
        await page.evaluate(() => localStorage.setItem('easybin-next-settings', JSON.stringify({ language: 'en', region: 'de', station: { autoCapture: false } })));
        await page.goto('/next/?mode=station');
        await seeing(page);
        await checkItem(page).click();
        await expect(page.locator('.station[data-screen="looking"]')).toBeVisible();
        expect(await moving()).toBe(0);
        release();
    });
});
