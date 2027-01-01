/* Typed search on the phone and the desktop: instant, offline, no AI, no scan counted. */
const { test, expect } = require('@playwright/test');

const SHOTS = process.env.SHOTS_DIR;

async function open(page, view, { language = 'en', region = 'de', used = 0 } = {}) {
    const calls = [];
    await page.route('https://llm.endemicmedia.com/**', route => { calls.push(1); return route.abort(); });
    await page.addInitScript(({ settings, used }) => {
        if (localStorage.getItem('easybin-next-settings')) return;
        localStorage.setItem('easybin-next-settings', JSON.stringify(settings));
        const now = new Date();
        if (used) localStorage.setItem('easybin-daily-scans', JSON.stringify({ day: `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`, used }));
    }, { settings: { language, region, installHintDismissed: true }, used });
    await page.setViewportSize(view === 'desktop' ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    await page.goto(`/next/index.html?mode=${view}`);
    await expect(page.locator('.shutter, .check')).toBeEnabled();
    return calls;
}

const box = page => page.getByRole('searchbox', { name: 'What do you want to throw away?' });
const hits = page => page.locator('.hit');
const startSearch = page => page.getByRole('button', { name: 'Search by name' }).click();
const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/search-${name}.png` });

for (const view of ['phone', 'desktop']) {
    test.describe(view, () => {
        test('an answer without a picture, an AI request or a scan', async ({ page }) => {
            const calls = await open(page, view);
            await shot(page, `${view}-start`);
            await startSearch(page);
            await expect(box(page)).toBeFocused();
            await box(page).fill('white spirit bottle');
            await expect(hits(page).first()).toContainText('Hazardous waste collection');
            await box(page).fill('wine botle');
            await expect(hits(page).first()).toContainText('wine bottle');
            await shot(page, `${view}-hits`);
            await hits(page).first().click();
            await expect(page.locator('.binname')).toHaveText('Glass container');
            await expect(page.locator('.answer')).toBeFocused();
            await expect(page.locator('.what')).toHaveText('wine bottle');
            await expect(page.getByText('Is this right?')).toHaveCount(0);
            await shot(page, `${view}-answer`);
            await expect(page.locator('.quota')).toContainText('50 left today');
            expect(calls).toEqual([]);
            expect(await page.evaluate(() => ['easybin-daily-scans', 'easybin-next-history', 'easybin-impact-v1'].map(key => localStorage.getItem(key)))).toEqual([null, null, null]);
            await page.getByRole('button', { name: 'Search again' }).click();
            await expect(box(page)).toHaveValue('');
            await page.keyboard.press('Escape');
            await page.getByRole('button', { name: 'Use the camera' }).click();
            await expect(page.locator('.phone')).toHaveAttribute('data-phase', 'live');
        });

        test('works offline', async ({ page, context }) => {
            await open(page, view);
            // The offline copy must be complete first; under load that takes longer than opening the page.
            await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
            await context.setOffline(true);
            await startSearch(page);
            await box(page).fill('batery');
            await page.keyboard.press('Enter');
            await expect(page.locator('.binname')).toHaveText('Battery collection box');
        });

        test('is offered when the free scans are used up', async ({ page }) => {
            await open(page, view, { used: 50 });
            await page.locator('.shutter, .check').click();
            await expect(page.locator('.problem')).toHaveAttribute('data-code', 'limit');
            await shot(page, `${view}-limit`);
            await page.locator('.problem').getByRole('button', { name: 'Search by name' }).click();
            await box(page).fill('banana peel');
            await page.keyboard.press('Enter');
            await expect(page.locator('.binname')).toHaveText('Organic bin');
        });

        test('asks about dirt and says when a container must be empty', async ({ page }) => {
            await open(page, view);
            await startSearch(page);
            await box(page).fill('pizza box');
            await page.keyboard.press('Enter');
            await expect(page.locator('.dirt')).toContainText('Is it clean and dry?');
            await page.locator('.dirt').getByRole('button', { name: 'No' }).click();
            await expect(page.locator('.binname')).toHaveText('Residual waste');
            expect(await page.evaluate(() => localStorage.getItem('easybin-impact-v1'))).toBeNull();
            await page.getByRole('button', { name: 'Search again' }).click();
            await box(page).fill('empty spray can');
            await page.keyboard.press('Enter');
            await expect(page.locator('.careful')).toContainText('Only if it is completely empty.');
            await expect(page.locator('.careful')).toBeInViewport({ ratio: 1 });
            await shot(page, `${view}-careful`);
        });

        test('parts, notes and words it does not know', async ({ page }) => {
            await open(page, view);
            await startSearch(page);
            await box(page).fill('zzzz');
            await expect(page.locator('.find .note')).toHaveText('Not in the list. Try another word or take a photo.');
            await page.keyboard.press('Enter');
            await expect(box(page)).toBeVisible();
            await box(page).fill('jar with lid');
            await page.keyboard.press('Enter');
            await expect(page.locator('.apart li')).toHaveText(['glass jar → Glass container', 'jar lid → Yellow bin / bag (packaging)']);
        });
    });
}

test('Ctrl+K opens the search on a desktop, a single slash does not', async ({ page }) => {
    await open(page, 'desktop');
    await page.keyboard.press('/');
    await expect(page.locator('dialog')).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await expect(box(page)).toBeFocused();
    await expect(box(page)).toHaveValue('');
});

test('is there without a camera too, and in every language', async ({ page }) => {
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotFoundError')); });
    for (const [language, button, query, bin] of [['de', 'Nach Namen suchen', 'gluhbirne', 'Elektroaltgeräte-Sammelstelle'],
        ['it', 'Cerca per nome', 'lampadina', 'Raccolta RAEE'], ['pt', 'Buscar pelo nome', 'lampada', 'Coleta de eletrônicos']]) {
        await page.goto('/next/index.html?mode=phone');
        await page.evaluate(language => localStorage.setItem('easybin-next-settings', JSON.stringify({ language, region: 'de' })), language);
        await page.setViewportSize({ width: 360, height: 640 });
        await page.reload();
        await page.getByRole('button', { name: button }).click();
        await page.getByRole('searchbox').fill(query);
        await shot(page, `nocam-${language}`);
        await page.keyboard.press('Enter');
        await expect(page.locator('.binname')).toHaveText(bin);
    }
});

test('targets are at least 44px and nothing is cut off on a small phone', async ({ page }) => {
    await open(page, 'phone');
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.locator('.find-open')).toBeInViewport({ ratio: 1 });
    await shot(page, 'small-start');
    await startSearch(page);
    await box(page).fill('bottle');
    const bad = await page.locator('dialog button:visible, dialog input:visible').evaluateAll(all => all.map(el => [el.textContent, el.getBoundingClientRect()])
        .filter(([, b]) => b.width < 43.5 || b.height < 43.5 || b.left < 0 || b.right > innerWidth).map(([name]) => name));
    expect(bad).toEqual([]);
    await shot(page, 'small-hits');
    // On its side nothing covers the shutter.
    await page.locator('dialog .close').click();
    await page.setViewportSize({ width: 640, height: 360 });
    await shot(page, 'side');
    await page.locator('.shutter').click({ trial: true });
    await page.locator('.find-open').click();
    await expect(box(page)).toBeInViewport({ ratio: 1 });
});

for (const [language, region, label, danger, name, note, example, typo] of [
    ['es', 'co', 'Buscar por nombre', 'lejia', 'lejía', 'Nunca lo deposites en un contenedor doméstico', 'pilas, caja de pizza…', 'medicamnetos'],
    ['fr', 'fr', 'Chercher par nom', 'eau de javel', 'eau de javel', 'Ne le jetez jamais dans un bac', 'ampoule, boîte à pizza…', 'medicamants'],
    ['nl', 'be', 'Zoeken op naam', 'bleekmiddel', 'bleekmiddel', 'Gooi het nooit in een gewone afvalbak', 'gloeilamp, pizzadoos…', 'medicijnne'],
    ['sv', 'se', 'Sök på namn', 'klorin', 'klorin', 'Släng den aldrig i hushållets sopkärl', 'glödlampa, pizzakartong…', 'läkemdel'],
    ['nb', 'no', 'Søk på navn', 'klorin', 'klorin', 'Kast den aldri i avfallsdunkene hjemme', 'lyspære, pizzaeske…', 'medisnier'],
    ['da', 'dk', 'Søg på navn', 'klorin', 'klorin', 'Smid den aldrig i affaldsspandene derhjemme', 'elpære, pizzabakke…', 'mediicn'],
    ['pl', 'de', 'Szukaj po nazwie', 'wybielacz', 'wybielacz', 'Nigdy nie wyrzucaj do domowego pojemnika', 'żarówka, karton po pizzy…', 'lekartswo'],
    ['tr', 'de', 'Adla ara', 'çamaşır suyu', 'çamaşır suyu', 'Asla evdeki atık kutularına atmayın', 'ampul, pizza kutusu…', 'ilaçalr'],
    ['uk', 'it', 'Пошук за назвою', 'відбілювач', 'відбілювач', 'Ніколи не викидайте в побутовий сміттєвий бак', 'лампочка, коробка від піци…', 'медикамнети']
]) {
    test(`searching in the interface in ${language}`, async ({ page }) => {
        const calls = await open(page, 'phone', { language, region });
        await page.getByRole('button', { name: label }).first().click();
        const box = page.getByRole('searchbox');
        await expect(box).toHaveAttribute('placeholder', example);
        await expect(page.locator('dialog .note')).toHaveCount(0); // no "only English words"
        // Each example shown finds something first.
        for (const word of example.replace('…', '').split(', ')) {
            await box.fill(word);
            await expect(hits(page).first()).toContainText(language === 'es' && word === 'pilas' ? 'pila' : word);
        }
        await box.fill(typo);
        await expect(hits(page).first()).toContainText(/^(medicamentos|médicaments|medicijnen|läkemedel|medisiner|medicin|leki|ilaç|ліки)/);
        await box.fill(danger);
        await expect(hits(page).first()).toContainText(name);
        await page.setViewportSize({ width: 320, height: 568 });
        await shot(page, `hits-${language}`);
        await hits(page).first().click();
        await expect(page.getByText(note).first()).toBeVisible();
        await shot(page, `answer-${language}`);
        expect(await page.locator('.binname').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect(calls).toEqual([]);
    });
}

test('Spanish, French and Dutch names are fetched only when asked for', async ({ page, context }) => {
    const fetched = [];
    const errors = [];
    page.on('request', request => { if (request.url().includes('/search/names/')) fetched.push(request.url().split('/').pop()); });
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    for (const language of ['en', 'de']) {
        await page.goto('/next/index.html?mode=phone');
        await page.evaluate(language => localStorage.setItem('easybin-next-settings', JSON.stringify({ language, region: 'de' })), language);
        await page.reload();
        await page.locator('.find-open').click();
        await page.getByRole('searchbox').fill('batery');
        await expect(hits(page).first()).toBeVisible();
    }
    expect(fetched).toEqual([]);

    const top = (lang, query) => page.evaluate(async ([lang, query]) => {
        await window.EasyBin.loadSearchNames(lang);
        const [hit] = window.EasyBin.searchItems(query, { lang });
        return [hit.id, hit.name];
    }, [lang, query]);
    expect(await top('es', 'lejia')).toEqual(['bleach', 'lejía']);
    expect(await top('es', 'pilas')).toEqual(['battery', 'pila']);
    expect(fetched).toEqual(['es.json']);
    expect(await top('fr', 'piles')).toEqual(['battery', 'pile']);
    expect(await top('nl', 'verfblik')).toEqual(['paint', 'verf']);
    expect(fetched).toEqual(['es.json', 'fr.json', 'nl.json']);
    expect(errors).toEqual([]);
});
