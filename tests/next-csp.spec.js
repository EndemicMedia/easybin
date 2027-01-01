/* The page's own security policy (next/index.html): nothing the app does breaks it. The AI is always mocked. */
const { test, expect } = require('@playwright/test');

const AI = 'https://llm.endemicmedia.com/**';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxAADDAwMABMHAQJm0tIrAAAAAElFTkSuQmCC';
const picture = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') };
const ITEMS = [{ name: 'Wine bottle', category: 'glass', confidence: 0.6, contaminated: true, deposit: false }, { name: 'AA battery', category: 'battery', confidence: 0.9 }];

let broken;
test.beforeEach(async ({ context, page }) => {
    await context.route(AI, route => route.fulfill({
        contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
        body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ items: ITEMS }) }], stop_reason: 'end_turn' })
    }));
    broken = [];
    await page.exposeFunction('violation', text => broken.push(text));
    await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', event => window.violation(`${event.violatedDirective} ${event.blockedURI}`));
        if (!localStorage.getItem('easybin-next-settings')) localStorage.setItem('easybin-next-settings', JSON.stringify({ language: 'en', region: 'de' }));
        // A browser without a share sheet, and one with a voice for the read-aloud button.
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
        const engine = { speak() {}, cancel() {}, speaking: false, getVoices: () => [{ lang: 'en-US', name: 'test', localService: true }], addEventListener() {}, removeEventListener() {} };
        Object.defineProperty(window, 'speechSynthesis', { value: engine });
        window.SpeechSynthesisUtterance = function () {};
    });
    page.on('console', message => /Content Security Policy/.test(message.text()) && broken.push(message.text()));
    page.on('pageerror', error => broken.push(error.message));
});

const answered = page => expect(page.locator('.binname')).toBeVisible();
async function phone(page) {
    await page.goto('/next/?mode=phone');
    await expect(page.locator('.shutter')).toBeEnabled();
}

test('the policy is in force', async ({ page }) => {
    await phone(page);
    const ran = await page.evaluate(() => {
        const script = document.createElement('script');
        script.textContent = 'window.injected = true';
        document.body.append(script);
        return window.injected === true;
    });
    expect(ran).toBe(false);
    await expect.poll(() => broken.length).toBeGreaterThan(0);
});

test('phone: scan, share, voice, history, settings, photo, paste', async ({ page }) => {
    await phone(page);
    await page.locator('.shutter').click();
    await answered(page);
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await page.keyboard.press('Escape');
    await page.locator('input.picker').setInputFiles(picture);
    await answered(page);
    await page.keyboard.press('Escape');
    await page.evaluate(async png => {
        const data = new DataTransfer();
        data.items.add(new File([await (await new Response(Uint8Array.from(atob(png), c => c.charCodeAt(0)))).blob()], 'a.png', { type: 'image/png' }));
        document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, PNG);
    await answered(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'History' }).click();
    await expect(page.getByRole('dialog', { name: 'History' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('.chip.settings').click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    expect(broken).toEqual([]);
});

test('search and the reminder file', async ({ page }) => {
    await phone(page);
    await page.getByRole('button', { name: 'Search by name' }).click();
    await page.getByRole('searchbox').fill('wine bottle');
    await page.locator('.hit').first().click();
    await answered(page);
    await page.goto('/next/?mode=phone');
    await page.locator('.chip.settings').click();
    await page.getByRole('button', { name: /Collection reminders/ }).click();
    await page.getByRole('checkbox', { name: 'Monday' }).check();
    const download = page.waitForEvent('download');
    await page.locator('.reminders button[type="submit"]').click();
    expect((await download).suggestedFilename()).toBe('easybin.ics');
    expect(broken).toEqual([]);
});

test('desktop: scan and a chosen file', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/next/?mode=desktop');
    await expect(page.locator('.check')).toBeEnabled();
    await page.locator('.check').click();
    await answered(page);
    await page.locator('input[type=file]').setInputFiles(picture);
    await answered(page);
    expect(broken).toEqual([]);
});

test('location', async ({ page, context }) => {
    await context.grantPermissions(['camera', 'geolocation']);
    await context.setGeolocation({ latitude: 52.52, longitude: 13.405 });
    await phone(page);
    await page.locator('.chip.settings').click();
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.locator('.status')).toContainText('Germany');
    expect(broken).toEqual([]);
});

test('station: an answer and the setup', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/next/?mode=station');
    // The button can be pressed before the camera has its first picture; then nothing happens.
    await expect.poll(() => page.evaluate(() => document.querySelector('.station video')?.videoWidth || 0)).toBeGreaterThan(0);
    await page.locator('.check-button').click();
    await expect(page.locator('.station')).toHaveAttribute('data-screen', 'answer', { timeout: 15000 });
    await page.goto('/next/?mode=station&setup=1');
    await page.locator('.bin-editor input[type=color]').first().fill('#123456');
    await expect(page.locator('.setup .binrow')).toBeVisible();
    expect(broken).toEqual([]);
});

test('the start error is styled without an inline style', async ({ page }) => {
    await page.route('**/next/data/countries.json', route => route.abort());
    await page.goto('/next/?mode=phone');
    const message = page.locator('.boot-error');
    await expect(message).toContainText('EasyBin could not load');
    await expect(message).toHaveCSS('padding-top', '24px');
    expect(broken.filter(text => /style/.test(text))).toEqual([]);
});
