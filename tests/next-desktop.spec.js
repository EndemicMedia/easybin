/* The desktop view and the choice between phone, desktop and station. The AI is always mocked. */
const { test, expect } = require('@playwright/test');

const PAGE = '/next/index.html';
const SHOTS = process.env.SHOTS_DIR;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxAADDAwMABMHAQJm0tIrAAAAAElFTkSuQmCC';
const item = (name, category, more = {}) => ({ name, category, confidence: 0.95, contaminated: false, deposit: false, tip: '', ...more });
const TUB = item('Yoghurt tub', 'plastic', { tip: 'Tear the foil lid off first.' });

/** Mocks the AI; `replies` are used in turn, the last one repeats. */
async function mockAI(page, ...replies) {
    const calls = [];
    await page.route('https://llm.endemicmedia.com/**', async route => {
        calls.push(route.request().postDataJSON());
        const reply = replies[Math.min(calls.length, replies.length) - 1] || {};
        if (reply.wait) await reply.wait;
        await route.fulfill({
            status: reply.status || 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify(reply.body || { content: [{ type: 'text', text: JSON.stringify({ items: reply.items || [TUB] }) }], stop_reason: 'end_turn' })
        });
    });
    return calls;
}

async function open(page, { query = '', settings = {} } = {}) {
    await page.addInitScript(values => {
        if (!localStorage.getItem('easybin-next-settings')) localStorage.setItem('easybin-next-settings', JSON.stringify(values));
    }, { language: 'en', region: 'de', ...settings });
    await page.goto(PAGE + query);
}

const mode = (page, expected) => expect(page.locator('html')).toHaveAttribute('data-mode', expected);
const check = page => page.getByRole('button', { name: 'Check item' });
const settings = page => page.getByRole('button', { name: /^Settings:/ });
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('easybin-next-settings')).mode);

/** The picture area is on screen and shows real, moving or frozen content. */
async function seesCamera(page) {
    const video = page.locator('.view video');
    await expect(video).toBeVisible();
    await expect(page.locator('.freeze')).toHaveCount(0);
    const time = await video.evaluate(v => v.currentTime);
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(time);
    expect(await video.evaluate(v => !v.paused && v.videoWidth > 0)).toBe(true);
}
async function seesPicture(page) {
    const picture = page.locator('.view .freeze');
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true);
    const box = await picture.boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThan(150);
    // Nothing lies on top of the picture's middle.
    expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y).closest('.view')), [box.x + box.width / 2, box.y + box.height / 2])).toBe(true);
}

test.describe('which mode', () => {
    test('a wide window with a mouse gets the desktop view, touch devices the phone view', async ({ page, isMobile }) => {
        await mockAI(page);
        if (isMobile) await page.setViewportSize({ width: 1366, height: 1024 });
        await open(page);
        await mode(page, isMobile ? 'phone' : 'desktop');
    });

    test('the address decides for one visit and is not saved', async ({ page }) => {
        await mockAI(page);
        for (const name of ['phone', 'desktop', 'station']) {
            await open(page, { query: `?mode=${name}` });
            await mode(page, name);
            expect(await saved(page)).toBeUndefined();
        }
        await open(page, { query: '?setup=1' });
        await mode(page, 'station');
        await expect(page.getByRole('dialog', { name: 'Station setup' })).toBeVisible();
    });

    test('the view can be changed in the settings, also against the address', async ({ page }) => {
        await mockAI(page);
        await open(page, { query: '?mode=desktop' });
        await settings(page).click();
        await page.locator('dialog .choice', { hasText: 'Phone' }).click();
        await mode(page, 'phone');
        await expect(page.locator('dialog')).toBeVisible();
        expect(new URL(page.url()).search).toBe('');
        await page.reload();
        await mode(page, 'phone');
        await expect(page.getByRole('button', { name: 'Scan this item' })).toBeEnabled();
        await settings(page).click();
        await page.locator('dialog .choice', { hasText: 'Desktop' }).click();
        await page.keyboard.press('Escape');
        await expect(check(page)).toBeEnabled();
    });

    test('station mode is kept, hides the personal features and can be left', async ({ page, isMobile }) => {
        if (isMobile) await page.setViewportSize({ width: 1280, height: 800 });
        await mockAI(page);
        await open(page, { query: '?mode=desktop' });
        await settings(page).click();
        await page.getByRole('button', { name: /^Station mode/ }).click();
        await mode(page, 'station');
        await page.goto(PAGE); // as the installed app starts
        await mode(page, 'station');

        await expect.poll(() => page.locator('.station .camera video').evaluate(v => v.readyState)).toBe(4);
        await page.locator('.check-button').click();
        await expect(page.locator('.station')).toHaveAttribute('data-screen', 'answer');
        for (const name of ['Share', 'Local rules', 'History', 'Yes', 'No']) await expect(page.getByText(name, { exact: true })).toHaveCount(0);
        expect(await page.evaluate(() => [localStorage.getItem('easybin-next-history'), localStorage.getItem('easybin-impact-v1')])).toEqual([null, null]);

        const logo = await page.getByTestId('logo').boundingBox();
        await page.mouse.move(logo.x + 20, logo.y + 20);
        await page.mouse.down();
        await expect(page.getByRole('dialog', { name: 'Station setup' })).toBeVisible();
        await page.mouse.up();
        await page.getByRole('button', { name: 'Leave station mode' }).click();
        await mode(page, isMobile ? 'phone' : 'desktop');
        expect(await saved(page)).toBe('auto');
    });

    test('saving the station setup keeps this browser a station', async ({ page }) => {
        await mockAI(page);
        await open(page, { query: '?setup=1' });
        await page.getByRole('button', { name: 'Save' }).click();
        await page.goto(PAGE);
        await mode(page, 'station');
    });

    test('resizing during an answer keeps the answer and the camera', async ({ page, isMobile }) => {
        test.skip(isMobile, 'needs a mouse');
        await page.setViewportSize({ width: 1280, height: 800 });
        await mockAI(page);
        await open(page);
        await check(page).click();
        await expect(page.locator('.binname')).toHaveText('Yellow bin / bag (packaging)');
        const stream = await page.evaluate(() => document.querySelector('video').srcObject.id);
        await page.setViewportSize({ width: 390, height: 844 });
        await mode(page, 'phone');
        await expect(page.locator('.binname')).toBeVisible();
        await page.setViewportSize({ width: 1280, height: 800 });
        await mode(page, 'desktop');
        await expect(page.locator('.binname')).toBeVisible();
        await page.getByRole('button', { name: 'Scan again' }).click();
        await seesCamera(page);
        expect(await page.evaluate(() => document.querySelector('video').srcObject.id)).toBe(stream);
    });
});

test.describe('desktop', () => {
    test.beforeEach(({ page }) => page.setViewportSize({ width: 1440, height: 900 }));
    const start = async (page, options) => {
        await open(page, { query: '?mode=desktop', ...options });
        await expect(check(page)).toBeEnabled();
    };

    test('never scans by itself', async ({ page }) => {
        const calls = await mockAI(page);
        await start(page);
        await page.waitForTimeout(12000); // Chromium's fake camera moves all the time
        expect(calls).toHaveLength(0);
        await seesCamera(page);
    });

    test('the picture stays beside the panel through two scans, and the answer stays', async ({ page }) => {
        test.setTimeout(60000);
        let release;
        const calls = await mockAI(page, { wait: new Promise(r => { release = r; }) }, { items: [item('Wine bottle', 'glass')] });
        await start(page);
        await seesCamera(page);
        await check(page).click();
        await expect(page.getByRole('heading', { name: 'Looking…' })).toBeVisible();
        await seesPicture(page);
        release();
        await expect(page.locator('.binname')).toHaveText('Yellow bin / bag (packaging)');
        await seesPicture(page);
        await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'de-packaging');
        await page.waitForTimeout(12000);
        await expect(page.locator('.binname')).toBeVisible();
        await page.getByRole('button', { name: 'Scan again' }).click();
        await seesCamera(page);
        await expect(check(page)).toBeFocused();
        await expect(page.locator('.bin.is-target')).toHaveCount(0);

        await page.mouse.click(300, 400);
        await page.keyboard.press('Space');
        await expect(page.locator('.binname')).toHaveText('Glass container');
        await seesPicture(page);
        // A drop-off point joins the row when it is the answer.
        await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'de-glass');
        await page.keyboard.press('Escape');
        await expect(page.locator('.bin')).toHaveCount(4);
        expect(calls).toHaveLength(2);
    });

    test('the webcam picture is mirrored on screen, not in what is sent; own photos never', async ({ page }) => {
        await mockAI(page);
        await start(page);
        const flip = target => page.locator(target).evaluate(e => getComputedStyle(e).transform);
        expect(await flip('.view video')).toBe('matrix(-1, 0, 0, 1, 0, 0)');
        await check(page).click();
        await expect(page.locator('.binname')).toBeVisible();
        expect(await flip('.freeze')).toBe('matrix(-1, 0, 0, 1, 0, 0)');
        await page.getByRole('button', { name: 'Scan again' }).click();
        await page.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
        await expect(page.locator('.binname')).toBeVisible();
        expect(await flip('.freeze')).toBe('none');
    });

    for (const kind of ['paste', 'drop']) {
        test(`a picture can be given by ${kind}`, async ({ page }) => {
            const calls = await mockAI(page);
            await start(page);
            await page.evaluate(([kind, png]) => {
                const data = new DataTransfer();
                data.items.add(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], 'a.png', { type: 'image/png' }));
                document.body.dispatchEvent(kind === 'paste'
                    ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
                    : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
            }, [kind, PNG]);
            await expect(page.locator('.binname')).toBeVisible();
            await seesPicture(page);
            expect(calls).toHaveLength(1);
        });
    }

    test('without a camera a photo still works', async ({ page }) => {
        await mockAI(page);
        await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotFoundError')); });
        await open(page, { query: '?mode=desktop' });
        await expect(page.getByRole('heading', { name: 'No camera found' })).toBeVisible();
        await page.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
        await expect(page.locator('.binname')).toBeVisible();
        await seesPicture(page);
    });

    for (const [width, height] of [[1000, 600], [1024, 700], [1280, 800], [1440, 900], [1920, 1080], [390, 844]]) {
        for (const scheme of ['light', 'dark']) {
            test(`every state fits ${width}x${height} ${scheme}`, async ({ page }) => {
                test.setTimeout(60000);
                await page.setViewportSize({ width, height });
                await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
                let release;
                await mockAI(page, { wait: new Promise(r => { release = r; }) }, { items: [item('AA battery', 'battery', { tip: 'Tape the ends.' }), TUB] },
                    { items: [item('', 'unknown', { confidence: 0 })] }, { status: 500, body: {} });
                const look = async name => {
                    const outside = await page.evaluate(() => {
                        const root = document.querySelector('.phone');
                        const bad = [...document.querySelectorAll('.view, .card, .nocam, .bins, .top, .card footer button, .binrow li')]
                            .filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; })
                            .map(e => e.className);
                        const small = [...document.querySelectorAll('.phone button, .phone a')].filter(e => e.getBoundingClientRect().height < 44).map(e => e.textContent);
                        return { bad, small, wide: root.scrollWidth > root.clientWidth };
                    });
                    expect(outside, name).toEqual({ bad: [], small: [], wide: false });
                    if (SHOTS) await page.screenshot({ path: `${SHOTS}/desk-${width}-${scheme}-${name}.png` });
                };
                await start(page);
                await seesCamera(page);
                await look('1-start');
                await check(page).click();
                await seesPicture(page);
                await look('2-looking');
                release();
                for (const name of ['3-answer', '4-battery', '5-unsure']) {
                    await expect(page.locator('.binname')).toBeVisible();
                    await seesPicture(page);
                    await look(name);
                    await page.getByRole('button', { name: 'Scan again' }).click();
                    await check(page).click();
                }
                await expect(page.locator('.problem')).toBeVisible();
                await seesPicture(page);
                await look('6-failed');
                await page.keyboard.press('Escape');
                await page.getByRole('button', { name: 'History' }).click();
                await look('7-history');
                await page.locator('dialog .entry').last().click();
                await seesPicture(page);
                await look('8-from-history');
                await page.keyboard.press('Escape');
                await settings(page).click();
                await look('9-settings');
            });
        }
    }
});
