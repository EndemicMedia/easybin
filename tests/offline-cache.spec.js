const { test, expect } = require('@playwright/test');

test('service worker caches the shell and serves offline navigation', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => {
        await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const cached = await page.evaluate(async () => {
        const keys = await caches.keys();
        const name = keys.find(key => key.startsWith('easybin-static-'));
        const cache = await caches.open(name);
        return {
            offline: Boolean(await cache.match('/offline.html')),
            config: Boolean(await cache.match('/src/js/config.js')),
            utilities: Boolean(await cache.match('/src/css/utilities.css'))
        };
    });
    expect(cached).toEqual({ offline: true, config: true, utilities: true });
    await context.setOffline(true);
    // Chromium's context offline emulation does not reliably block worker fetches.
    // Make the worker network failure explicit while retaining real Cache Storage.
    await context.serviceWorkers()[0].evaluate(() => {
        self.fetch = () => Promise.reject(new TypeError('Simulated network outage'));
    });
    try {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await expect(page.locator('#app-title-text')).toContainText('EasyBin');
        await expect(page.locator('#api-keys-modal')).toBeHidden();
        const navigation = await page.goto('/not-cached-offline-route', { waitUntil: 'domcontentloaded' });
        expect(navigation.status()).toBe(200);
        await expect(page.locator('body')).toContainText('Offline');
    } finally {
        await context.setOffline(false);
    }
});
