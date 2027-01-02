/*
 * What browsers go through that knew the address before this app was there: the old app with its
 * worker and history, the preview at next/ with its own worker, old links. The old files come
 * from the git history, so this needs a full clone. The server speaks like GitHub Pages
 * (sub-path /easybin/, files may be reused for 10 minutes). The AI is always mocked.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');
const { test, expect } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');
const OLD = 'cba7170c86a491377478229a66b002ac65db2784'; // the last commit with the old app
const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml' };
const NEW_CACHE = `easybin-app-${fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/shell-[0-9a-f]{12}/)[0]}`;

const oldFiles = new Map();
function oldFile(name) {
    if (!oldFiles.has(name)) {
        let body = null;
        try {
            body = execFileSync('git', ['show', `${OLD}:${name}`], { cwd: ROOT, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] });
        } catch (_) { /* not in the old app */ }
        oldFiles.set(name, body);
    }
    return oldFiles.get(name);
}
function newFile(name) {
    const file = path.join(ROOT, name);
    return file.startsWith(ROOT) && fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file) : null;
}

let site;
test.beforeAll(() => { expect(oldFile('sw.js'), 'the old app is in the git history (full clone)').toBeTruthy(); });
test.beforeEach(async ({ context }) => {
    site = { old: true, down: false, maxAge: 600 };
    const server = http.createServer((request, response) => {
        if (site.down) return request.socket.destroy();
        let name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).replace(/^\/easybin\//, '');
        if (!name || name.endsWith('/')) name += 'index.html';
        const body = (site.old ? oldFile : newFile)(name);
        response.writeHead(body ? 200 : 404, { 'Content-Type': TYPES[name.split('.').pop()] || 'text/plain', 'Cache-Control': `max-age=${site.maxAge}` });
        response.end(body || 'Not found');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    site.close = () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); });
    // The old app registers no worker on "localhost"; this name is the same computer.
    site.home = `http://easybin.localhost:${server.address().port}/easybin/`;
    await context.grantPermissions(['camera'], { origin: new URL(site.home).origin });
    await context.route(/llm\.endemicmedia|cdnjs|ipapi/, route => route.abort());
});
test.afterEach(async () => { await site.close(); });

const names = page => page.evaluate(() => caches.keys());
const workers = page => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations())
    .map(r => `${new URL(r.scope).pathname} ${new URL((r.active || r.waiting || r.installing).scriptURL).pathname}`).sort());
const steady = (page, check) => expect.poll(() => check(page).catch(() => null), { timeout: 20000 });
const newApp = page => expect(page.locator('.phone')).toBeVisible();

async function useOldApp(page) {
    await page.goto(site.home);
    await expect(page.locator('#app-title-text')).toBeVisible();
    await steady(page, workers).toEqual(['/easybin/ /easybin/sw.js']);
    await steady(page, () => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.reload(); // now the worker writes its second cache
    await steady(page, names).toEqual(['easybin-static-v2.0', 'easybin-dynamic-v2.0']);
    await page.evaluate(() => {
        localStorage.setItem('trashSeparatorHistory_v2', JSON.stringify([{
            id: 'scan-1', timestamp: '2026-12-30T10:00:00.000Z', region: 'de', image: '',
            item: { itemName: 'Old wine bottle', primaryBin: 'recyclable', primaryConfidence: 0.9, material: 'Glass', isContaminated: false }
        }]));
        localStorage.setItem('easybin-impact-v1', JSON.stringify({ items: 7 }));
        localStorage.setItem('easybin-license', 'KEY');
    });
}

for (const [when, maxAge] of [['within the 10 minutes a browser reuses files', 600], ['later', 0]]) {
    test(`from the old app to this one, a visit ${when}`, async ({ page }) => {
        test.setTimeout(400000);
        site.maxAge = maxAge;
        await useOldApp(page);
        const before = await page.context().newCDPSession(page).then(cdp => cdp.send('Page.getAppId'));
        site.old = false;

        await page.goto(site.home); // old or new, whatever the browser still holds: this brings the new worker
        await steady(page, async () => (await names(page)).includes(NEW_CACHE)).toBe(true);
        await page.goto(`${site.home}?mode=phone`);
        await newApp(page);
        // Chromium replaces the old worker when it is idle: at once or after 30 s, but with a debugger
        // attached, as here, sometimes only at its limit of 5 minutes. A worker that does not ask to
        // take over (skipWaiting) never gets there while the page is open.
        await expect.poll(() => names(page).catch(() => null), { timeout: 330000 }).toEqual([NEW_CACHE]);
        expect(await workers(page)).toEqual(['/easybin/ /easybin/sw.js']);

        // The same installed app for the browser, so its icon stays and opens this one.
        const after = await page.context().newCDPSession(page).then(cdp => cdp.send('Page.getAppId'));
        expect(before.appId || before.recommendedId).toBe(after.appId);
        expect(after.appId).toBe(site.home);

        // The history, the totals and a bought key are still there.
        await steady(page, () => page.evaluate(() => localStorage.getItem('easybin-next-history') || '')).toContain('Old wine bottle');
        await page.getByRole('button', { name: 'History' }).click();
        await expect(page.getByRole('dialog', { name: 'History' })).toContainText('Old wine bottle');
        expect(await page.evaluate(() => [JSON.parse(localStorage.getItem('easybin-impact-v1')).items, window.Upgrade.licenseKey()])).toEqual([7, 'KEY']);

        // And it opens without a network, also from an address that is not there.
        site.down = true;
        await page.goto(`${site.home}?mode=phone`);
        await newApp(page);
        await page.goto(`${site.home}offline.html`);
        await expect(page).toHaveURL(site.home);
        await expect(page.locator('#app > *').first()).toBeVisible();
    });
}

test('an old app that stays open gets no new files and is new after a reload', async ({ page, context }) => {
    await useOldApp(page);
    site.old = false;
    const other = await context.newPage();
    await other.goto(`${site.home}?mode=phone`);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update().then(() => {}));
    await steady(page, async () => (await names(page)).includes(NEW_CACHE)).toBe(true);
    await expect(page.locator('#app-title-text')).toBeVisible();
    await page.reload();
    await expect(page.locator('#app > *').first()).toBeVisible();
    await expect(page.locator('#app-title-text')).toHaveCount(0);
});

test('going back to the old app works: its worker takes over and clears this one\'s files', async ({ page }) => {
    site.old = false;
    await page.goto(`${site.home}?mode=phone`);
    await steady(page, names).toEqual([NEW_CACHE]);
    await steady(page, () => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    site.old = true;
    await page.reload(); // still from the saved files; the old worker arrives behind it
    await steady(page, async () => (await names(page)).includes(NEW_CACHE)).toBe(false);
    await page.goto(site.home);
    await expect(page.locator('#app-title-text')).toBeVisible();
});

async function usePreview(page, query = '?mode=phone') {
    await page.goto(`${site.home}next/${query}`);
    await expect(page.locator('#app > *').first()).toBeVisible();
    await steady(page, async () => (await names(page)).some(name => name.startsWith('eb-next-'))).toBe(true);
    await steady(page, () => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.evaluate(() => window.EasyBin.store.save({ language: 'de', region: 'it' }));
}

test('the preview\'s own worker sends its page here, with the query and the setup part, and goes', async ({ page }) => {
    await usePreview(page);
    site.old = false;
    await page.goto(`${site.home}next/?mode=station&setup=1#setup=abc`);
    await page.waitForURL(url => url.pathname === '/easybin/', { timeout: 20000 });
    expect(new URL(page.url()).searchParams.get('mode')).toBe('station');
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'station');
    await steady(page, names).toEqual([NEW_CACHE]);
    expect(await workers(page)).toEqual(['/easybin/ /easybin/sw.js']);
    expect(await page.evaluate(() => { const { language, region } = window.EasyBin.store.settings(); return [language, region]; })).toEqual(['de', 'it']);
});

test('opening the app also clears away the preview\'s worker and files', async ({ page }) => {
    await usePreview(page);
    site.old = false;
    await page.goto(`${site.home}?mode=phone`);
    await newApp(page);
    await steady(page, workers).toEqual(['/easybin/ /easybin/sw.js']);
    await steady(page, names).toEqual([NEW_CACHE]);
});

test('links to next/ lead here with their query, first visit and offline', async ({ page }) => {
    site.old = false;
    for (const [address, rest] of [['next/?mode=phone', '?mode=phone'], ['next/index.html?mode=desktop', '?mode=desktop'], ['next/', ''], ['next/?mode=station#x', '?mode=station#x']]) {
        await page.goto(site.home + address);
        await page.waitForURL(site.home + rest);
        await expect(page.locator('#app > *').first()).toBeVisible();
    }
    await page.goto(`${site.home}?mode=phone`);
    await steady(page, () => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    site.down = true;
    await page.goto(`${site.home}next/?mode=phone#x`);
    await expect(page).toHaveURL(`${site.home}?mode=phone#x`);
    await newApp(page);
});

test('search engines may list the app, and the site stays verified', async ({ page }) => {
    site.old = false;
    await page.goto(site.home);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    const verified = oldFile('index.html').toString().match(/google-site-verification" content="([^"]+)"/)[1];
    await expect(page.locator('meta[name="google-site-verification"]')).toHaveAttribute('content', verified);
    const map = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    for (const [, address] of map.matchAll(/<loc>https:\/\/endemicmedia\.github\.io\/easybin\/(.*?)<\/loc>/g)) {
        expect((await page.request.get(site.home.replace('easybin.localhost', '127.0.0.1') + address)).status(), address).toBe(200);
    }
});
