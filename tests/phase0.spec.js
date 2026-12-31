const { test, expect } = require('@playwright/test');

const answer = item => ({ content: [{ type: 'text', text: JSON.stringify({ items: [item] }) }], stop_reason: 'end_turn' });
const bottle = { itemName: 'Mock Bottle', primaryBin: 'recyclable', primaryConfidence: 0.95, material: 'Glass' };
const failed = { itemName: 'Identification Failed', primaryBin: 'error', primaryConfidence: 0, reasoning: 'Too blurred.' };

async function mockAI(page, item = bottle) {
    await page.route('https://llm.endemicmedia.com/**', route => route.fulfill({ json: answer(item) }));
}

async function scan(page) {
    await page.locator('#open-camera-button').click();
    await page.waitForFunction(() => document.querySelector('#camera').videoWidth > 0);
    await page.locator('#scan-button').click();
}

// True when the element is on screen and nothing is drawn over its centre.
const unobstructed = locator => locator.evaluate(el => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= 0 && box.bottom <= window.innerHeight && el.contains(hit);
});

const overlapping = (page, a, b) => page.evaluate(([a, b]) => {
    const r = document.querySelector(a).getBoundingClientRect();
    const s = document.querySelector(b).getBoundingClientRect();
    return r.left < s.right && s.left < r.right && r.top < s.bottom && s.top < r.bottom;
}, [a, b]);

test.beforeEach(async ({ page }) => {
    await page.route('https://llm.endemicmedia.com/**', route => route.abort());
    await page.route('https://ipapi.co/**', route => route.fulfill({ json: { country_code: 'US' } }));
});

for (const [width, height] of [[390, 844], [360, 640]]) {
    test(`phone ${width}x${height}: the camera comes first and nothing covers Open Camera`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        const camera = await page.locator('#camera-container').boundingBox();
        expect(camera.y).toBeLessThan(20);
        expect(camera.height).toBeGreaterThan(height * 0.55);
        expect(await unobstructed(page.locator('#open-camera-button'))).toBe(true);
        expect(await page.locator('footer').evaluate(el => getComputedStyle(el).position)).toBe('static');
    });
}

for (const [width, height] of [[390, 844], [360, 640], [1440, 900]]) {
    test(`${width}x${height}: the status does not overlap the buttons`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await mockAI(page);
        await page.goto('/');
        expect(await overlapping(page, '#app-status', '#view-all-history')).toBe(false);
        await scan(page);
        await expect(page.locator('#item-name')).toHaveText('Mock Bottle');
        for (const button of ['#save-button', '#share-button', '#retake-button']) {
            expect(await overlapping(page, '#app-status', button)).toBe(false);
        }
    });
}

test('desktop: the footer sits below the cards', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    for (const card of ['.results-card', '.controls-card', '.quick-actions-card']) {
        expect(await overlapping(page, 'footer', card)).toBe(false);
    }
    expect((await page.locator('footer').boundingBox()).y).toBeLessThan(900);
});

test('stays light on a dark system until the user switches, and dark is readable', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.goto('/');
    const luminance = selector => page.locator(selector).evaluate(el => {
        const [r, g, b] = getComputedStyle(el).color.match(/\d+/g).map(Number);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    });
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    expect(await luminance('#instructions-text')).toBeLessThan(0.4);

    await page.locator('#animated-theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect.poll(() => luminance('#instructions-text')).toBeGreaterThan(0.7);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 23, 42)');
    await expect(page.locator('body')).toHaveCSS('background-image', 'none');

    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
});

test('has no dead controls', async ({ page }) => {
    await page.goto('/');
    for (const id of ['#scan-button-old', '#settings-button', '#enable-notifications-button']) {
        await expect(page.locator(id)).toHaveCount(0);
    }
});

for (const [name, opener, overlay] of [
    ['history', '#history-button', '#history-modal'],
    ['tips', '#tips-button', '#quick-tips-overlay'],
    ['impact', '#stats-fab', '#stats-modal'],
    ['upgrade', '#upgrade-button', '#upgrade-modal']
]) {
    test(`${name} dialog: focus moves in and back, Escape closes, the close button is usable`, async ({ page }) => {
        await page.goto('/');
        if (name === 'upgrade') {
            await page.evaluate(() => {
                window.AppConfig.UPGRADE_URL = 'https://whop.com/checkout/plan_test';
                document.dispatchEvent(new Event('DOMContentLoaded'));
            });
        }
        await page.locator(opener).focus();
        await page.keyboard.press('Enter');
        const dialog = page.locator(`${overlay} [role="dialog"]`);
        await expect(dialog).toBeVisible();
        const close = dialog.locator('[data-dialog-close]');
        await expect(close).toBeFocused();
        await expect(close).toHaveAttribute('aria-label', 'Close');
        const box = await close.boundingBox();
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(page.locator(opener)).toBeFocused();
    });
}

test('counts down the free scans and says the limit resets tomorrow', async ({ page }) => {
    await mockAI(page);
    await page.goto('/');
    await expect(page.locator('#scans-left')).toHaveText('50 free scans left today');
    await page.evaluate(() => {
        const now = new Date();
        const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
        localStorage.setItem('easybin-daily-scans', JSON.stringify({ day, used: 49 }));
    });
    await page.reload();
    await expect(page.locator('#scans-left')).toHaveText('1 free scan left today');
    await scan(page);
    await expect(page.locator('#scans-left')).toHaveText('0 free scans left today');
    await page.locator('#retake-button').click();
    await page.locator('#scan-button').click();
    await expect(page.locator('#output [role="alert"]')).toHaveText('Daily scan limit reached. You can scan again tomorrow.');
    await expect(page.locator('#app-status')).toBeHidden();
    await expect(page.locator('#scans-left')).toBeHidden();
});

test('a limit reported by the server gives the same message and no other status', async ({ page }) => {
    await page.route('https://llm.endemicmedia.com/**', route => route.fulfill({
        status: 429,
        headers: { 'X-RateLimit-Reset': '2030-01-01T00:00:00Z', 'Access-Control-Expose-Headers': 'X-RateLimit-Reset' },
        json: { error: { code: 'daily_cap_exceeded', message: 'cap' } }
    }));
    await page.goto('/');
    await scan(page);
    await expect(page.locator('#output [role="alert"]')).toHaveText('Daily scan limit reached. You can scan again tomorrow.');
    await expect(page.locator('#app-status')).toBeHidden();
});

test('a failed identification offers no share or save', async ({ page }) => {
    await mockAI(page, failed);
    await page.goto('/');
    await scan(page);
    await expect(page.locator('#item-description')).toHaveText('Too blurred.');
    await expect(page.locator('#retake-button')).toBeVisible();
    await expect(page.locator('#share-button')).toBeHidden();
    await expect(page.locator('#save-button')).toBeHidden();

    await mockAI(page);
    await page.locator('#retake-button').click();
    await page.locator('#scan-button').click();
    await expect(page.locator('#share-button')).toBeVisible();
    await expect(page.locator('#save-button')).toBeVisible();
});

test('German glass is sent to the bottle bank', async ({ page }) => {
    await mockAI(page);
    await page.goto('/');
    await page.selectOption('#country-select', 'de');
    await scan(page);
    await expect(page.locator('#bin-header .bin-name-region')).toHaveText('Altglascontainer');
    await expect(page.locator('#bin-instructions')).toContainText('Not the yellow bin');
});

test('the interface follows the chosen language', async ({ page }) => {
    await page.goto('/');
    await page.selectOption('#language-select', 'de');
    await expect(page.locator('#open-camera-button')).toContainText('Kamera öffnen');
    await expect(page.locator('#view-all-history')).toContainText('Ganzen Verlauf ansehen');
    await expect(page.locator('#app-status')).toContainText('Kamera öffnen');
    await expect(page.locator('#scans-left')).toContainText('50');
    await page.locator('#tips-button').click();
    await expect(page.locator('#quick-tips-overlay')).toContainText('Bessere Fotos');
    await page.locator('#next-tip').click();
    await expect(page.locator('#tips-content')).toContainText('Recyclingregeln');
    await page.keyboard.press('Escape');
    await page.locator('#stats-fab').click();
    await expect(page.locator('#stats-modal')).toContainText('Ihre Wirkung');
    await expect(page.locator('#stats-content')).toContainText('Erfolge');
});
