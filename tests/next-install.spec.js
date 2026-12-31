/* Home-screen install and offline shell of the new app. The AI is always mocked. */
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

const AI = 'https://llm.endemicmedia.com/**';
const PAGE = '/next/index.html?mode=phone';
const NEXT = path.join(__dirname, '../next');
// Run by people in Node, never by the page.
const NOT_CONNECTED = /^(i18n|search|modules)\//; // added to the app next
const BUILD_ONLY = ['i18n/check.js', 'i18n/extract.js'];
const SHOTS = process.env.SHOTS_DIR;
const SHELL = `eb-next-${fs.readFileSync(path.join(NEXT, 'sw.js'), 'utf8').match(/shell-v\d+/)[0]}`;

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const UA = {
    safari: `${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`,
    chrome: `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`,
    instagram: `${IPHONE} Mobile/15E148 Instagram 300.0.0.0`,
    webview: `${IPHONE} Mobile/15E148`,
    oldChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/110.0 Mobile/15E148 Safari/604.1'
};

const ANSWER = { content: [{ type: 'text', text: JSON.stringify({ items: [{ name: 'Wine bottle', category: 'glass', confidence: 0.95, contaminated: false, deposit: false }] }) }], stop_reason: 'end_turn' };

// Every test talks to the mock, through the context so worker requests are caught too.
test.beforeEach(async ({ context }) => {
    await context.route(AI, route => route.fulfill({
        contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(ANSWER)
    }));
});

async function open(page, language = 'en') {
    await page.addInitScript(language => {
        if (!localStorage.getItem('easybin-next-settings')) localStorage.setItem('easybin-next-settings', JSON.stringify({ language, region: 'de' }));
    }, language);
    await page.goto(PAGE);
    await expect(page.locator('.phone')).toBeVisible();
}

const openSettings = page => page.locator('.chip.settings').click();
const installRow = page => page.locator('.install-row');
const hint = page => page.locator('.install-hint');

async function scan(page) {
    const shutter = page.locator('.shutter');
    await expect(shutter).toBeEnabled();
    await shutter.click();
    await expect(page.locator('.binname')).toBeVisible();
}

const offerPrompt = page => page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.prompted = 0;
    event.prompt = async () => { window.prompted++; };
    window.dispatchEvent(event);
    return event.defaultPrevented;
});

const controlled = page => page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/next/sw.js'));

async function shot(page, name) {
    if (!SHOTS) return;
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished)));
    await page.screenshot({ path: path.join(SHOTS, `${name}-${test.info().project.name}.png`) });
}

test.describe('manifest and icons', () => {
    test('the manifest is for next/ and its icons have the stated sizes', async ({ page }) => {
        await open(page);
        const href = await page.locator('link[rel="manifest"]').getAttribute('href');
        const url = new URL(href, page.url()).href;
        const manifest = await (await page.request.get(url)).json();
        expect(manifest).toMatchObject({ name: 'EasyBin', short_name: 'EasyBin', display: 'standalone', id: '/easybin/next/' });
        expect(new URL(manifest.start_url, url).pathname).toBe('/next/');
        expect(new URL(manifest.scope, url).pathname).toBe('/next/');
        expect(manifest.icons.map(i => `${i.purpose} ${i.sizes}`)).toEqual(['any 192x192', 'any 512x512', 'maskable 512x512']);
        const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
        for (const [src, size] of [...manifest.icons.map(i => [i.src, i.sizes]), [apple, '180x180']]) {
            const loaded = await page.evaluate(src => new Promise((resolve, reject) => {
                const image = new Image();
                image.onload = () => resolve(`${image.naturalWidth}x${image.naturalHeight}`);
                image.onerror = () => reject(new Error(`missing ${src}`));
                image.src = src;
            }), new URL(src, url).href);
            expect(loaded, src).toBe(size);
        }
        await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0b0d0f');
    });

    test('Chromium finds nothing that blocks installing', async ({ page }) => {
        await open(page);
        await controlled(page);
        const cdp = await page.context().newCDPSession(page);
        const { errors, url } = await cdp.send('Page.getAppManifest');
        expect(url).toContain('/next/manifest.json');
        expect(errors).toEqual([]);
        const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
        // Playwright's contexts are off the record, which Chrome never installs from.
        expect(installabilityErrors.map(e => e.errorId).filter(id => id !== 'in-incognito')).toEqual([]);
    });
});

test.describe('service worker', () => {
    test('every file of the page is in the offline list', () => {
        const html = fs.readFileSync(path.join(NEXT, 'index.html'), 'utf8');
        const sw = fs.readFileSync(path.join(NEXT, 'sw.js'), 'utf8');
        const used = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
        expect(used.length).toBeGreaterThan(10);
        for (const file of used) expect(sw, file).toContain(`'${file}'`);
    });

    test('every script, style, wording and rule file of the app is in the offline list', () => {
        const sw = fs.readFileSync(path.join(NEXT, 'sw.js'), 'utf8');
        const files = fs.readdirSync(NEXT, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
            .map(entry => path.relative(NEXT, path.join(entry.parentPath || entry.path, entry.name)).split(path.sep).join('/'))
            .filter(file => /\.(js|css|json)$/.test(file) && file !== 'sw.js' && !BUILD_ONLY.includes(file) && !NOT_CONNECTED.test(file));
        expect(files).toContain('data/countries/de.json');
        for (const file of files) expect(sw, file).toContain(`'${file}'`);
    });

    test('registers for next/ and the app reopens offline, in both layouts', async ({ page, context }) => {
        await open(page);
        await controlled(page);
        expect(await page.evaluate(async () => new URL((await navigator.serviceWorker.ready).scope).pathname)).toBe('/next/');
        await context.setOffline(true);
        await page.reload();
        await expect(page.locator('.phone')).toBeVisible();
        await expect(page.locator('.banner')).toBeVisible();
        await page.goto('/next/?mode=station');
        await expect(page.locator('html')).toHaveAttribute('data-mode', 'station');
        await expect(page.locator('#app > *').first()).toBeVisible();
    });

    test('only shell files are cached, never the AI, and caches of others are left alone', async ({ page }) => {
        await page.goto('/next/manifest.json');
        await page.evaluate(async () => {
            for (const name of ['eb-next-shell-v0', 'easybin-static-v2.0']) await caches.open(name);
        });
        await open(page);
        await controlled(page);
        await scan(page);
        await page.evaluate(() => fetch('/README.md'));
        const cached = () => page.evaluate(async () => {
            const names = await caches.keys();
            const urls = [];
            for (const name of names) urls.push(...(await (await caches.open(name)).keys()).map(r => r.url));
            return { names, urls };
        });
        await expect.poll(async () => (await cached()).names).not.toContain('eb-next-shell-v0');
        const { names, urls } = await cached();
        expect(names.sort()).toEqual(['easybin-static-v2.0', SHELL]);
        expect(urls.length).toBeGreaterThan(20);
        expect(urls.filter(u => /llm\.endemicmedia|messages|README/.test(u))).toEqual([]);
    });

    test('works beside the old app\'s worker: neither deletes the other\'s cache', async ({ page }) => {
        // The old page does not register on localhost, so register its real worker here.
        await page.goto('/next/manifest.json');
        await page.evaluate(async () => {
            await navigator.serviceWorker.register('/sw.js', { scope: '/' });
            await navigator.serviceWorker.ready;
        });
        await open(page);
        await controlled(page);
        const state = () => page.evaluate(async () => ({
            scopes: (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname).sort(),
            caches: await caches.keys()
        }));
        const { scopes, caches: names } = await state();
        expect(scopes).toEqual(['/', '/next/']);
        expect(names).toContain(SHELL);
        expect(names).toContain('easybin-static-v2.0');
    });
});

test.describe('install offers', () => {
    test('nothing is offered while the browser offers nothing', async ({ page }) => {
        await open(page);
        await scan(page);
        await expect(hint(page)).toHaveCount(0);
        await openSettings(page);
        await expect(installRow(page)).toHaveCount(0);
    });

    test('Chrome: the settings entry opens the browser prompt, once', async ({ page }) => {
        await open(page);
        expect(await offerPrompt(page)).toBe(true);
        await openSettings(page);
        await shot(page, 'settings');
        await installRow(page).click();
        expect(await page.evaluate(() => window.prompted)).toBe(1);
        await expect(installRow(page)).toHaveCount(0);
    });

    test('the hint comes after a successful scan and stays dismissed', async ({ page }) => {
        await open(page);
        await offerPrompt(page);
        await expect(hint(page)).toHaveCount(0);
        await scan(page);
        await expect(hint(page)).toBeVisible();
        await shot(page, 'hint');
        await page.getByRole('button', { name: 'Not now' }).click();
        await expect(hint(page)).toHaveCount(0);
        await page.reload();
        await offerPrompt(page);
        await scan(page);
        await expect(hint(page)).toHaveCount(0);
        await page.keyboard.press('Escape');
        await openSettings(page);
        await expect(installRow(page)).toBeVisible();
    });

    test('the hint\'s button installs', async ({ page }) => {
        await open(page);
        await offerPrompt(page);
        await scan(page);
        await hint(page).getByRole('button', { name: 'Install' }).click();
        expect(await page.evaluate(() => window.prompted)).toBe(1);
        await expect(hint(page)).toHaveCount(0);
    });

    test('the offer goes away once the app is installed', async ({ page }) => {
        await open(page);
        await offerPrompt(page);
        await openSettings(page);
        await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
        await expect(installRow(page)).toHaveCount(0);
    });

    test('the station never shows an offer', async ({ page }) => {
        await page.goto('/next/?mode=station');
        await expect(page.locator('#app > *').first()).toBeVisible();
        expect(await offerPrompt(page)).toBe(true);
        await expect(page.getByText('Install app')).toHaveCount(0);
    });

    for (const [name, ua] of [['display-mode', null], ['iOS navigator.standalone', UA.safari]]) {
        test(`hidden when running standalone (${name})`, async ({ browser, baseURL }) => {
            const context = await browser.newContext({ baseURL, permissions: ['camera'], ...(ua && { userAgent: ua }) });
            await context.route(AI, route => route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(ANSWER) }));
            const page = await context.newPage();
            await page.addInitScript(ios => {
                if (ios) return Object.defineProperty(navigator, 'standalone', { value: true });
                const real = window.matchMedia.bind(window);
                window.matchMedia = q => q === '(display-mode: standalone)' ? { matches: true } : real(q);
            }, Boolean(ua));
            await open(page);
            await offerPrompt(page);
            await scan(page);
            await expect(hint(page)).toHaveCount(0);
            await page.keyboard.press('Escape');
            await openSettings(page);
            await expect(page.locator('dialog')).toBeVisible();
            await expect(installRow(page)).toHaveCount(0);
            await context.close();
        });
    }

    test('which iOS browser gets which instructions', async ({ page }) => {
        await open(page);
        const kinds = await page.evaluate(ua => ({
            ...Object.fromEntries(Object.entries(ua).map(([k, v]) => [k, window.EasyBin.install.iosKind(v, 5)])),
            ipad: window.EasyBin.install.iosKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15', 5),
            mac: window.EasyBin.install.iosKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15', 0)
        }), UA);
        expect(kinds).toEqual({ safari: 'safari', chrome: 'browser', instagram: 'inapp', webview: 'inapp', oldChrome: 'inapp', ipad: 'safari', mac: null });
    });
});

test.describe('iOS Safari', () => {
    test.use({ userAgent: UA.safari });

    for (const [language, title, add] of [
        ['en', 'Install app', 'Add to Home Screen'], ['de', 'App installieren', 'Zum Home-Bildschirm'],
        ['it', 'Installa l’app', 'Aggiungi alla schermata Home'], ['pt', 'Instalar app', 'Adicionar à Tela de Início']
    ]) {
        test(`illustrated steps in ${language}`, async ({ page }) => {
            await open(page, language);
            await openSettings(page);
            await installRow(page).click();
            const dialog = page.getByRole('dialog', { name: title });
            await expect(dialog.locator('.howto li')).toHaveCount(3);
            await expect(dialog.locator('.howto svg')).toHaveCount(3);
            await expect(dialog).toContainText(add);
            await shot(page, `ios-safari-${language}`);
            await page.keyboard.press('Escape');
            await expect(dialog).toHaveCount(0);
        });
    }

    test('the hint opens the steps, and Escape returns to the answer', async ({ page }) => {
        await open(page);
        await scan(page);
        await hint(page).getByRole('button', { name: 'Show me how' }).click();
        await expect(page.getByRole('dialog', { name: 'Install app' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog', { name: 'Install app' })).toHaveCount(0);
        await expect(page.locator('.binname')).toBeVisible();
    });
});

test.describe('other iOS browsers', () => {
    test.describe('Chrome', () => {
        test.use({ userAgent: UA.chrome });
        test('share from the browser, Safari as the fallback', async ({ page }) => {
            await open(page);
            await openSettings(page);
            await installRow(page).click();
            await expect(page.getByRole('dialog', { name: 'Install app' })).toContainText('Open this page in Safari');
            await shot(page, 'ios-chrome');
        });
    });

    test.describe('in an app', () => {
        test.use({ userAgent: UA.instagram });
        test('says to open Safari and copies the link', async ({ page }) => {
            await page.addInitScript(() => {
                Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } });
            });
            await open(page);
            await openSettings(page);
            await installRow(page).click();
            const dialog = page.getByRole('dialog', { name: 'Install app' });
            await expect(dialog).toContainText('Open the page in Safari');
            await dialog.getByRole('button', { name: 'Copy link' }).click();
            await expect(dialog.getByRole('status')).toHaveText('Link copied.');
            expect(await page.evaluate(() => window.copied)).toContain('/next/');
            await shot(page, 'ios-inapp');
        });
    });
});
