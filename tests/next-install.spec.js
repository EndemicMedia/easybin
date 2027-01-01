/* Home-screen install and offline shell of the new app. The AI is always mocked. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { stamp } = require('../tools/stamp-sw.js');

const AI = 'https://llm.endemicmedia.com/**';
const PAGE = '/next/index.html?mode=phone';
const NEXT = path.join(__dirname, '../next');
// Run by people in Node, never by the page.
const BUILD_ONLY = ['i18n/check.js'];
const SHOTS = process.env.SHOTS_DIR;
const SHELL = `eb-next-${fs.readFileSync(path.join(NEXT, 'sw.js'), 'utf8').match(/shell-[0-9a-f]{12}/)[0]}`;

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

// Not waitForFunction: it needs eval, which the page's security policy refuses.
const controlled = page => expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/next/sw.js') || false)
    .catch(() => false), { timeout: 15000 }).toBe(true);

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
            .filter(file => /\.(js|css|json)$/.test(file) && file !== 'sw.js' && !BUILD_ONLY.includes(file));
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

/*
 * A server of its own (port chosen by the system) that can be slow, say nothing, go away or
 * hold another release: files in `changed` replace the ones on disk.
 */
async function serve() {
    const root = path.join(__dirname, '..');
    const types = { html: 'text/html; charset=utf-8', js: 'application/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };
    const site = { delay: 0, hang: false, down: false, changed: new Map() };
    const server = http.createServer((request, response) => {
        if (site.down) return request.socket.destroy();
        if (site.hang) return;
        setTimeout(() => {
            let name = new URL(request.url, 'http://localhost').pathname;
            if (name.endsWith('/')) name += 'index.html';
            const file = path.join(root, name);
            const body = site.changed.get(name) || (file.startsWith(root) && fs.existsSync(file) ? fs.readFileSync(file) : null);
            response.writeHead(body ? 200 : 404, { 'Content-Type': types[name.split('.').pop()] || 'text/plain', 'Cache-Control': 'max-age=600' });
            response.end(body || '');
        }, site.delay);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    site.url = `http://localhost:${server.address().port}/next/?mode=phone`;

    /** Puts other files on the server. Unless `stamped` is false, sw.js names them, as after tools/stamp-sw.js. */
    site.release = (changes, { stamped = true } = {}) => {
        for (const [file, change] of Object.entries(changes)) {
            site.changed.set(`/next/${file}`, Buffer.from(change(fs.readFileSync(path.join(NEXT, file), 'utf8'))));
        }
        const read = file => {
            const name = file === './' ? 'index.html' : file;
            return site.changed.get(new URL(name, 'http://localhost/next/').pathname) || fs.readFileSync(path.join(NEXT, name));
        };
        const sw = fs.readFileSync(path.join(NEXT, 'sw.js'), 'utf8');
        const next = stamp(sw, stamped ? read : file => Buffer.concat([read(file), Buffer.from(' ')]));
        site.changed.set('/next/sw.js', Buffer.from(next));
        return `eb-next-${next.match(/shell-[0-9a-f]{12}/)[0]}`;
    };
    site.close = () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); });
    return site;
}

const RELEASE_B = {
    'phone/app.js': source => `${source}\nwindow.release = 'B';\n`,
    'i18n/en.json': source => source.replace('One item, fill the frame', 'Release B'),
    'i18n/de.json': source => source.replace(/("phone\.hint": ")[^"]*/, '$1Fassung B'),
    'core/geo.js': source => `${source}\nwindow.bordersOfB = true;\n`
};

const phone = async (context, url) => {
    const page = await context.newPage();
    await page.addInitScript(() => {
        if (!localStorage.getItem('easybin-next-settings')) localStorage.setItem('easybin-next-settings', JSON.stringify({ language: 'en', region: 'de' }));
    });
    await page.goto(url);
    await expect(page.locator('.phone')).toBeVisible();
    return page;
};
const state = page => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return {
        release: window.release || 'A', hint: window.EasyBin.i18n.t('phone.hint', {}, 'en'),
        busy: Boolean(registration.installing || registration.waiting), caches: (await caches.keys()).sort()
    };
});
/** Until the release on the server has arrived and its worker has taken over. */
const arrived = (page, name) => expect.poll(() => state(page).then(now => !now.busy && now.caches.includes(name)), { timeout: 15000 }).toBe(true);
const updated = page => page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update().then(() => {}));
// A closed page's release is kept for a minute after its start. This makes that minute pass.
const aged = page => page.evaluate(async () => {
    for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const { url } of await cache.keys()) if (url.includes('/~page/')) await cache.put(url, new Response('0'));
    }
});

test.describe('saved files first', () => {
    let site;
    test.beforeEach(async () => { site = await serve(); });
    test.afterEach(async () => { await site.close(); });

    for (const [name, trouble] of [['3 s for every request', { delay: 3000 }], ['a server that never answers', { hang: true }]]) {
        test(`the second start takes under a second with ${name}`, async ({ context }) => {
            const page = await phone(context, site.url);
            await controlled(page);
            Object.assign(site, trouble);
            const start = Date.now();
            await page.goto(site.url, { waitUntil: 'commit' });
            await expect(page.locator('.phone .shutter')).toBeVisible();
            expect(Date.now() - start).toBeLessThan(1000);
        });
    }

    test('offline: start, language, country, location and the station', async ({ context }) => {
        await context.grantPermissions(['camera', 'geolocation']);
        await context.setGeolocation({ latitude: 52.52, longitude: 13.405 });
        const page = await phone(context, site.url);
        await controlled(page);
        await page.evaluate(() => window.EasyBin.store.save({ region: 'it' }));
        site.down = true;
        await page.reload();
        await expect(page.locator('.phone')).toBeVisible();
        await page.locator('.chip.settings').click();
        await page.getByRole('radio', { name: 'Deutsch', exact: true }).check();
        await page.getByRole('radio', { name: 'Brasilien' }).check();
        await expect(page.locator('.chip.settings')).toContainText('Brasilien');
        expect(await page.evaluate(() => performance.getEntriesByName(new URL('core/geo.js', location.href).href).length)).toBe(0);
        await page.getByRole('button', { name: 'Standort verwenden' }).click();
        await expect(page.getByRole('radio', { name: 'Deutschland' })).toBeChecked();
        await page.goto(site.url.replace('phone', 'station'));
        await expect(page.locator('.station .check-button')).toBeVisible();
    });

    test('a new release is taken whole by the next start but one', async ({ context }) => {
        const page = await phone(context, site.url);
        await controlled(page);
        const before = await state(page);
        const after = site.release(RELEASE_B);

        await page.reload(); // the first start after the release: still all old, the new one arrives behind it
        await expect(page.locator('.phone')).toBeVisible();
        expect(await state(page)).toMatchObject({ release: 'A', hint: before.hint });
        await arrived(page, after);

        await page.reload(); // the next one: all new
        await expect(page.locator('.phone')).toBeVisible();
        expect(await state(page)).toMatchObject({ release: 'B', hint: 'Release B' });
    });

    test('an open page keeps its own files, also those it loads later', async ({ context }) => {
        const first = await phone(context, site.url);
        await controlled(first);
        const { hint, caches: [old] } = await state(first);
        const after = site.release(RELEASE_B);
        await updated(first);
        await arrived(first, after);

        // A page opened now is new, while the first one stays what it was.
        const second = await phone(context, site.url);
        expect(await state(second)).toMatchObject({ release: 'B', hint: 'Release B' });
        const later = await first.evaluate(async () => {
            const found = await window.EasyBin.countryAt(52.52, 13.405);
            await window.EasyBin.i18n.load('de');
            return { found, borders: Boolean(window.bordersOfB), hint: window.EasyBin.i18n.t('phone.hint', {}, 'de') };
        });
        expect(later).toMatchObject({ found: 'de', borders: false });
        expect(later.hint).not.toBe('Fassung B');
        expect(await state(first)).toMatchObject({ release: 'A', hint, caches: [old, after].sort() });

        // Once it is closed, the next start clears the old release away.
        await first.close();
        await aged(second);
        await second.reload();
        await expect.poll(() => second.evaluate(() => caches.keys())).toEqual([after]);
    });

    test('a server that holds half a release changes nothing', async ({ context }) => {
        const page = await phone(context, site.url);
        await controlled(page);
        const before = await state(page);
        site.release(RELEASE_B, { stamped: false }); // sw.js names other files than those served
        await page.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            const failed = new Promise(resolve => registration.addEventListener('updatefound', () => {
                const worker = registration.installing;
                worker.addEventListener('statechange', () => worker.state === 'redundant' && resolve());
            }));
            await registration.update();
            await failed;
        });
        await page.reload();
        await expect(page.locator('.phone')).toBeVisible();
        expect(await state(page)).toMatchObject({ release: 'A', hint: before.hint, busy: false });
        expect((await state(page)).caches).toContain(before.caches[0]);
    });
});

test.describe('only what is needed is loaded', () => {
    /** What the page itself fetched, and the size of the bodies on the wire. The worker's saving is not counted. */
    async function firstLoad(page, query) {
        const answers = [];
        page.on('response', response => answers.push(response));
        await page.goto(`/next/${query}`);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('#app > *').first()).toBeVisible();
        let bytes = 0;
        for (const answer of answers) bytes += (await answer.request().sizes()).responseBodySize;
        return { bytes, paths: answers.map(answer => new URL(answer.url()).pathname) };
    }

    test('a phone loads at most 115 KB, without the borders or the station', async ({ page }) => {
        const { bytes, paths } = await firstLoad(page, '?mode=phone');
        expect(paths).toContain('/next/phone/app.js');
        expect(paths.filter(file => /geo\.js|station\/.*\.js/.test(file))).toEqual([]);
        test.info().annotations.push({ type: 'first load', description: `${bytes} bytes` });
        console.log(`first load on a phone: ${bytes} bytes`);
        expect(bytes).toBeGreaterThan(50000);
        expect(bytes).toBeLessThanOrEqual(115 * 1024);
    });

    test('a station loads nothing of the phone app\'s scripts', async ({ page }) => {
        const { paths } = await firstLoad(page, '?mode=station');
        expect(paths).toContain('/next/station/app.js');
        // The common things (search/items.js, search/search.js for their names) and the voice are the station's too.
        expect(paths.filter(file => /phone\/.*\.js|geo\.js|history|figures|impact|reminders/.test(file))).toEqual([]);
    });
});
