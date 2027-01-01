/* Phone layout of the new app. The camera is Chromium's fake one; the AI is always mocked. */
const { test, expect } = require('@playwright/test');

const AI = 'https://llm.endemicmedia.com/**';
const URL = '/next/index.html?mode=phone';
const LIMIT_KEY = 'easybin-daily-scans';
const HISTORY_KEY = 'easybin-next-history';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxAADDAwMABMHAQJm0tIrAAAAAElFTkSuQmCC', 'base64');
const SHOTS = process.env.SHOTS_DIR;

const item = (name, category, more = {}) => ({ name, category, confidence: 0.95, contaminated: false, deposit: false, ...more });
const BOTTLE = item('Wine bottle', 'glass');
const PLASTIC = item('Plastic bottle', 'plastic');
const BATTERY = item('AA battery', 'battery');
const answerBody = items => ({ content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn' });

/** Mocks the AI. `replies` are used in turn, the last one repeats. */
async function mockAI(page, ...replies) {
    const requests = [];
    await page.route(AI, async route => {
        requests.push(route.request().postDataJSON());
        const reply = replies[Math.min(requests.length, replies.length) - 1] || { items: [BOTTLE] };
        if (reply.wait) await reply.wait;
        if (reply.abort) return route.abort('failed');
        await route.fulfill({
            status: reply.status || 200,
            contentType: 'application/json',
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify(reply.body || answerBody(reply.items || [BOTTLE]))
        });
    });
    return requests;
}

async function settings(page, values) {
    await page.addInitScript(values => {
        if (!localStorage.getItem('easybin-next-settings')) localStorage.setItem('easybin-next-settings', JSON.stringify(values));
    }, values);
}

async function open(page, { language = 'en', region = 'de' } = {}) {
    await settings(page, { language, region });
    await page.goto(URL);
    await expect(page.locator('.phone')).toBeVisible();
}

const ready = page => expect(page.getByRole('button', { name: 'Scan this item' })).toBeEnabled();
const shutter = page => page.getByRole('button', { name: 'Scan this item' });
const binName = page => page.locator('.binname');
const used = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}').used || 0, LIMIT_KEY);
async function scanOnce(page) {
    await ready(page);
    await shutter(page).click();
}

function failCamera(page, errorName) {
    return page.addInitScript(name => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', name));
    }, errorName);
}

test.describe('camera and capture', () => {
    test('shows the camera, one shutter and the scans left', async ({ page }) => {
        await mockAI(page);
        await open(page);
        await ready(page);
        await expect(page.locator('.phone video')).toBeVisible();
        expect(await page.locator('video').evaluate(v => v.videoWidth)).toBeGreaterThan(0);
        await expect(page.locator('.quota')).toContainText('50 left today');
        await expect(page.locator('.torch')).toHaveCount(0);
        await expect(page.getByRole('button', { name: /Settings: Germany, English/ })).toBeVisible();
    });

    test('sends a JPEG of at most 768px with the chosen language and model', async ({ page }) => {
        const requests = await mockAI(page);
        await open(page, { language: 'it', region: 'it' });
        const button = page.getByRole('button', { name: 'Scansiona l’oggetto' });
        await expect(button).toBeEnabled();
        await button.click();
        await expect(binName(page)).toHaveText('Vetro');
        expect(requests).toHaveLength(1);
        const [image] = requests[0].messages[0].content;
        expect(requests[0].model).toBe('deepseek-v4.1-flash');
        expect(requests[0].metadata.language).toBe('it');
        expect(image.source.media_type).toBe('image/jpeg');
        const size = await page.evaluate(data => new Promise(resolve => {
            const img = new Image();
            img.onload = () => resolve([img.width, img.height]);
            img.src = `data:image/jpeg;base64,${data}`;
        }), image.source.data);
        expect(Math.max(...size)).toBeLessThanOrEqual(768);
    });

    test('scanning state, then the answer with bin, item and steps', async ({ page }) => {
        let release;
        const requests = await mockAI(page, { wait: new Promise(r => { release = r; }) });
        await open(page);
        await scanOnce(page);
        await expect(page.locator('.hint')).toHaveText('Looking…');
        await expect(page.locator('.sweep')).toBeVisible();
        await expect(shutter(page)).toBeDisabled();
        release();
        await expect(binName(page)).toHaveText('Glass container');
        await expect(page.locator('.binhead')).toHaveCSS('background-color', 'rgb(27, 110, 44)');
        await expect(page.locator('.lead')).toContainText('Take it to');
        await expect(page.locator('.what')).toContainText('Wine bottle');
        await expect(page.locator('.what')).toContainText('Fairly sure');
        await expect(page.locator('.steps li')).toHaveCount(2);
        await expect(page.locator('.answer')).toBeFocused();
        expect(requests).toHaveLength(1);
        expect(await used(page)).toBe(1);
        await expect(page.locator('.quota')).toContainText('49 left today');
        await page.getByRole('button', { name: 'Scan again' }).click();
        await expect(page.locator('.answer')).toHaveCount(0);
        await expect(shutter(page)).toBeFocused();
    });

    test('keyboard: Enter scans and Escape closes the answer', async ({ page }) => {
        await mockAI(page);
        await open(page);
        await ready(page);
        await shutter(page).focus();
        await page.keyboard.press('Enter');
        await expect(binName(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.answer')).toHaveCount(0);
        await expect(shutter(page)).toBeFocused();
    });

    for (const way of ['button', 'Escape']) {
        test(`a scan can be cancelled by ${way}; its late answer is dropped but counted`, async ({ page }) => {
            let release;
            const requests = await mockAI(page, { wait: new Promise(r => { release = r; }), items: [PLASTIC] }, { items: [BOTTLE] });
            await open(page);
            await scanOnce(page);
            await expect(page.locator('.sweep')).toBeVisible();
            if (way === 'Escape') await page.keyboard.press('Escape');
            else await page.getByRole('button', { name: 'Cancel' }).click();
            await expect(page.locator('.sweep')).toHaveCount(0);
            await expect(shutter(page)).toBeFocused();
            expect(await used(page)).toBe(0);

            // The next scan does not wait for the old one, and is not disturbed by it.
            await scanOnce(page);
            await expect(binName(page)).toHaveText('Glass container');
            release();
            await expect.poll(() => used(page)).toBe(2);
            await expect(page.locator('.quota')).toContainText('48 left today');
            await expect(binName(page)).toHaveText('Glass container');
            expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).map(entry => entry.items[0].name), HISTORY_KEY)).toEqual(['Wine bottle']);
            expect(requests).toHaveLength(2);
        });
    }

    test('a cancelled scan that fails says nothing and costs nothing', async ({ page }) => {
        let release;
        await mockAI(page, { wait: new Promise(r => { release = r; }), status: 500, body: {} });
        await open(page);
        await scanOnce(page);
        const failed = page.waitForResponse(AI);
        await page.keyboard.press('Escape');
        release();
        await failed;
        await page.waitForTimeout(300);
        await expect(page.locator('.problem')).toHaveCount(0);
        await ready(page);
        expect(await used(page)).toBe(0);
    });

    test('a double tap costs one scan', async ({ page }) => {
        const requests = await mockAI(page);
        await open(page);
        await ready(page);
        await shutter(page).evaluate(b => { b.click(); b.click(); });
        await expect(binName(page)).toBeVisible();
        expect(requests).toHaveLength(1);
    });

    test('a photo can be picked instead', async ({ page }) => {
        const requests = await mockAI(page);
        await open(page);
        await ready(page);
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'Photo' }).click();
        await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
        await expect(binName(page)).toHaveText('Glass container');
        expect(requests[0].messages[0].content[0].source.media_type).toBe('image/jpeg');
    });

    test('a file that is not a picture is reported and not sent', async ({ page }) => {
        const requests = await mockAI(page);
        await open(page);
        await page.locator('input.picker').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nope') });
        await expect(page.locator('.problem')).toHaveAttribute('data-code', 'unreadable');
        await expect(page.getByRole('alertdialog')).toContainText('This is not a picture we can open');
        await expect(page.getByRole('alertdialog')).not.toContainText('No answer for this picture');
        await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
        expect(requests).toHaveLength(0);
        const chooser = page.waitForEvent('filechooser');
        await page.locator('.problem').getByRole('button', { name: 'Choose a photo' }).click();
        await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
        await expect(binName(page)).toHaveText('Glass container');
    });

    for (const [error, title, retry] of [
        ['NotAllowedError', 'Camera access is off', 1],
        ['NotFoundError', 'No camera found', 0],
        ['NotReadableError', 'The camera did not start', 1]
    ]) {
        test(`${error}: explains and offers the photo picker`, async ({ page }) => {
            await mockAI(page);
            await failCamera(page, error);
            await open(page);
            await expect(page.getByRole('heading', { name: title })).toBeVisible();
            await expect(shutter(page)).toHaveCount(0);
            await expect(page.getByRole('button', { name: 'Try the camera again' })).toHaveCount(retry);
            const chooser = page.waitForEvent('filechooser');
            await page.getByRole('button', { name: 'Choose a photo' }).click();
            await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
            await expect(binName(page)).toHaveText('Glass container');
        });
    }

    test('the camera can be tried again after the permission is given', async ({ page }) => {
        await mockAI(page);
        await page.addInitScript(() => {
            const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
            let first = true;
            navigator.mediaDevices.getUserMedia = options => {
                if (!first) return real(options);
                first = false;
                return Promise.reject(new DOMException('no', 'NotAllowedError'));
            };
        });
        await open(page);
        await page.getByRole('button', { name: 'Try the camera again' }).click();
        await ready(page);
    });

    test('torch button appears where supported and toggles', async ({ page }) => {
        await mockAI(page);
        await page.addInitScript(() => {
            window.torchCalls = [];
            MediaStreamTrack.prototype.getCapabilities = () => ({ torch: true });
            MediaStreamTrack.prototype.applyConstraints = async function (c) { window.torchCalls.push(c.advanced[0].torch); };
        });
        await open(page);
        await page.getByRole('button', { name: 'Turn torch on' }).click();
        await page.getByRole('button', { name: 'Turn torch off' }).click();
        await expect(page.getByRole('button', { name: 'Turn torch on' })).toHaveAttribute('aria-pressed', 'false');
        expect(await page.evaluate(() => window.torchCalls)).toEqual([true, false]);
    });
});

test.describe('answers', () => {
    test('not sure: says so, is counted, not kept in history', async ({ page }) => {
        await mockAI(page, { items: [item('', 'unknown', { confidence: 0.1 })] });
        await open(page);
        await scanOnce(page);
        await expect(binName(page)).toHaveText('Not sure');
        await expect(page.locator('.answer')).toContainText('Hold one item closer');
        await expect(page.locator('.what')).toContainText('Unknown item');
        expect(await used(page)).toBe(1);
        expect(await page.evaluate(key => localStorage.getItem(key), HISTORY_KEY)).toBeNull();
    });

    test('low confidence is marked', async ({ page }) => {
        await mockAI(page, { items: [item('Cup', 'paper', { confidence: 0.4 })] });
        await open(page);
        await scanOnce(page);
        await expect(page.locator('.sure')).toHaveText('Not certain');
    });

    for (const [confidence, text] of [[0.79, 'Not certain'], [0.8, 'Fairly sure']]) {
        test(`confidence ${confidence} reads "${text}"`, async ({ page }) => {
            await mockAI(page, { items: [item('Cup', 'paper', { confidence })] });
            await open(page);
            await scanOnce(page);
            await expect(page.locator('.sure')).toHaveText(text);
        });
    }

    test('several items can be switched between', async ({ page }) => {
        await mockAI(page, { items: [BOTTLE, PLASTIC, BATTERY] });
        await open(page);
        await scanOnce(page);
        await expect(page.locator('.several')).toContainText('3 things in this picture');
        // The dangerous one comes first, wherever the AI has put it; the others keep their order.
        await expect(page.locator('.several .pill').first()).toHaveText('AA battery');
        await expect(binName(page)).toHaveText('Battery collection box');
        await page.locator('.several .pill').nth(1).click();
        await expect(binName(page)).toHaveText('Glass container');
        await page.getByRole('button', { name: 'AA battery' }).click();
        await expect(binName(page)).toHaveText('Battery collection box');
        await expect(page.getByRole('button', { name: 'AA battery' })).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.answer')).toContainText('Never put it in a household bin.');
    });

    test('a cleaner bottle or spray can that may not be empty comes before a harmless thing', async ({ page }) => {
        await mockAI(page, { items: [PLASTIC, item('Deodorant spray', 'metal')] });
        await open(page);
        await scanOnce(page);
        await expect(page.locator('.several .pill').first()).toHaveText('Deodorant spray');
        await expect(binName(page)).toHaveText('Hazardous waste collection');
    });

    test('changing region and language re-renders the shown answer without a new request', async ({ page }) => {
        const requests = await mockAI(page, { items: [PLASTIC] });
        await open(page);
        await scanOnce(page);
        await expect(binName(page)).toHaveText('Yellow bin / bag (packaging)');
        await page.getByRole('button', { name: /Settings:/ }).click();
        await page.getByRole('radio', { name: 'Brazil' }).check();
        await expect(binName(page)).toHaveText('Red bin (plastic)');
        await page.getByRole('radio', { name: 'Português' }).check();
        await expect(binName(page)).toHaveText('Lixeira vermelha (plástico)');
        await expect(page.locator('html')).toHaveAttribute('lang', 'pt');
        await page.keyboard.press('Escape');
        await expect(page.locator('dialog')).toHaveCount(0);
        await expect(binName(page)).toBeVisible();
        await expect(page.getByRole('button', { name: /Configurações: Brasil, Português/ })).toBeFocused();
        expect(requests).toHaveLength(1);
        await page.reload();
        await expect(page.getByRole('button', { name: /Configurações: Brasil, Português/ })).toBeVisible();
    });

    for (const language of ['en', 'de', 'it', 'pt', 'es', 'fr', 'nl', 'sv', 'nb', 'da', 'pl', 'tr', 'uk']) {
        test(`${language}: the bin name fits a 360px screen`, async ({ page }) => {
            await page.setViewportSize({ width: 360, height: 640 });
            await mockAI(page, { items: [BATTERY, item('TV', 'electronics'), PLASTIC] });
            await open(page, { language });
            await expect(page.locator('.shutter')).toBeEnabled();
            await page.locator('.shutter').click();
            for (const pill of await page.locator('.pill').all()) {
                await pill.click();
                const fits = await binName(page).evaluate(el => el.scrollWidth <= el.clientWidth);
                expect(fits).toBe(true);
            }
            await expect(page.locator('.card footer .primary')).toBeInViewport({ ratio: 1 });
        });
    }
});

test.describe('limit, offline, busy, failed', () => {
    const atLimit = page => page.addInitScript(key => {
        const d = new Date();
        localStorage.setItem(key, JSON.stringify({ day: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, used: 50 }));
    }, LIMIT_KEY);

    test('daily limit reached: no request, clear message', async ({ page }) => {
        const requests = await mockAI(page);
        await atLimit(page);
        await open(page);
        await expect(page.locator('.hint')).toHaveText('No free scans left today');
        await expect(page.locator('.quota')).toContainText('0 left today');
        await scanOnce(page);
        const card = page.getByRole('alertdialog');
        await expect(card).toContainText('That’s all for today');
        await expect(card).toContainText('They come back');
        await expect(card.getByRole('button', { name: 'Try again' })).toHaveCount(0);
        await card.getByRole('button', { name: 'Close' }).click();
        await page.getByRole('button', { name: 'Photo' }).click();
        await expect(card).toBeVisible();
        expect(requests).toHaveLength(0);
    });

    test('the last free scan is used up', async ({ page }) => {
        await mockAI(page);
        await page.addInitScript(key => {
            const d = new Date();
            localStorage.setItem(key, JSON.stringify({ day: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, used: 49 }));
        }, LIMIT_KEY);
        await open(page);
        await scanOnce(page);
        await expect(binName(page)).toBeVisible();
        await expect(page.locator('.quota')).toContainText('0 left today');
    });

    for (const [code, title, reply] of [
        ['limit', 'That’s all for today', { status: 429, body: { error: { code: 'daily_cap_exceeded', message: 'cap' } } }],
        ['busy', 'The service is busy', { status: 429, body: { error: { code: 'rate_limited', message: 'slow' } } }],
        ['failed', 'That did not work', { status: 500, body: { error: { message: 'boom' } } }],
        ['failed', 'That did not work', { body: { content: [{ type: 'text', text: 'no json' }] } }]
    ]) {
        test(`${code} (${reply.status || 'bad answer'}): message, nothing counted`, async ({ page }) => {
            await mockAI(page, reply);
            await open(page);
            await scanOnce(page);
            await expect(page.locator('.problem')).toHaveAttribute('data-code', code);
            await expect(page.getByRole('heading', { name: title })).toBeVisible();
            expect(await used(page)).toBe(0);
            await page.keyboard.press('Escape');
            await expect(page.locator('.problem')).toHaveCount(0);
        });
    }

    test('the daily limit of the service shows in the scan count too, until it resets', async ({ page }) => {
        await page.clock.install({ time: new Date('2027-01-06T10:00:00') });
        await mockAI(page, { status: 429, body: { error: { code: 'daily_cap_exceeded', message: 'cap' } } }, { items: [BOTTLE] });
        await open(page);
        await scanOnce(page);
        await expect(page.locator('.problem')).toHaveAttribute('data-code', 'limit');
        await expect(page.locator('.quota')).toContainText('0 left today');
        await page.reload();
        await expect(page.locator('.quota')).toContainText('0 left today');
        await page.clock.setFixedTime(new Date('2027-01-07T00:01:00'));
        await page.reload();
        await expect(page.locator('.quota')).toContainText('50 left today');
    });

    test('a scan that works again brings the count back', async ({ page }) => {
        await mockAI(page, { status: 429, body: { error: { code: 'daily_cap_exceeded', message: 'cap' } } }, { items: [BOTTLE] });
        await open(page);
        await scanOnce(page);
        await expect(page.locator('.quota')).toContainText('0 left today');
        await page.keyboard.press('Escape');
        await scanOnce(page);
        await expect(binName(page)).toBeVisible();
        await expect(page.locator('.quota')).toContainText('49 left today');
    });

    test('try again sends the same picture', async ({ page }) => {
        const requests = await mockAI(page, { status: 500, body: {} }, { items: [BOTTLE] });
        await open(page);
        await scanOnce(page);
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(binName(page)).toBeVisible();
        expect(requests[1].messages[0].content[0].source.data).toBe(requests[0].messages[0].content[0].source.data);
        expect(await used(page)).toBe(1);
    });

    test('offline: banner and message, works again once online', async ({ page, context }) => {
        const requests = await mockAI(page);
        await open(page);
        await ready(page);
        await context.setOffline(true);
        await expect(page.locator('.banner')).toHaveText('Offline');
        await shutter(page).click();
        await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
        expect(requests).toHaveLength(0);
        await context.setOffline(false);
        await expect(page.locator('.banner')).toHaveCount(0);
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(binName(page)).toBeVisible();
    });
});

test.describe('history and impact', () => {
    test('keeps scans, re-opens, deletes and clears them', async ({ page }) => {
        const requests = await mockAI(page, { items: [BOTTLE] }, { items: [BATTERY, item('Napkin', 'residual')] });
        await open(page);
        await page.getByRole('button', { name: 'History' }).click();
        await expect(page.getByRole('dialog', { name: 'History' })).toContainText('Nothing yet');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: 'History' })).toBeFocused();

        for (let i = 0; i < 2; i++) {
            await scanOnce(page);
            await page.getByRole('button', { name: 'Scan again' }).click();
        }
        await page.getByRole('button', { name: 'History' }).click();
        const dialog = page.getByRole('dialog', { name: 'History' });
        await expect(dialog.locator('.entries li')).toHaveCount(2);
        await expect(dialog.locator('[data-stat="sorted"]')).toHaveText('3');
        await expect(dialog.locator('.impact dd')).toHaveCount(2); // counts only: no CO₂ figure without a source
        await expect(dialog).not.toContainText('CO₂');
        await expect(dialog.locator('[data-stat="streak"]')).toHaveText('1');
        await expect(dialog.locator('.milestones .reached')).toHaveText(['First item: reached']);
        await expect(dialog.locator('.bars li')).toHaveCount(3);

        await dialog.getByRole('button', { name: /^Wine bottle/ }).click();
        await expect(page.locator('dialog')).toHaveCount(0);
        await expect(binName(page)).toHaveText('Glass container');
        await expect(page.locator('.freeze')).toBeVisible();
        expect(requests).toHaveLength(2);
        expect(await used(page)).toBe(2);
        await page.keyboard.press('Escape');

        await page.getByRole('button', { name: 'History' }).click();
        await dialog.getByRole('button', { name: 'Delete Wine bottle' }).click();
        await expect(dialog.locator('.entries li')).toHaveCount(1);
        await dialog.getByRole('button', { name: 'Clear all' }).click();
        await expect(dialog.locator('.entries li')).toHaveCount(1);
        await dialog.getByRole('button', { name: 'Tap again to delete everything' }).click();
        await expect(dialog).toContainText('Nothing yet');
        await expect(dialog.locator('[data-stat="sorted"]')).toHaveText('3'); // the totals stay
        await page.reload();
        await page.getByRole('button', { name: 'History' }).click();
        await expect(dialog).toContainText('Nothing yet');
    });

    test('history and totals of the old app come along, and stay in the old app', async ({ page }) => {
        await mockAI(page);
        const picture = `data:image/png;base64,${PNG.toString('base64')}`;
        await page.addInitScript(picture => {
            if (localStorage.getItem('trashSeparatorHistory_v2')) return;
            const entry = (id, itemName, primaryBin, material) => ({ id, timestamp: `2026-06-0${id}T10:00:00.000Z`, image: picture, region: 'de', language: 'en',
                item: { itemName, primaryBin, material, primaryConfidence: 0.9, isContaminated: false } });
            localStorage.setItem('trashSeparatorHistory_v2', JSON.stringify([entry('2', 'Old jar', 'recyclable', 'Glass'), entry('1', 'Old peel', 'organic', 'Food')]));
            localStorage.setItem('easybin-impact-v1', JSON.stringify({ items: 57, co2Kg: 3.2, confirmed: 4, rejected: 1, streak: 2, lastDay: '2026-6-2' }));
        }, picture);
        await open(page);
        await scanOnce(page);
        await page.getByRole('button', { name: 'Scan again' }).click();
        await page.getByRole('button', { name: 'History' }).click();
        const dialog = page.getByRole('dialog', { name: 'History' });
        await expect(dialog.locator('.entry b')).toHaveText(['Wine bottle', 'Old jar', 'Old peel']);
        await expect(dialog.locator('[data-stat="sorted"]')).toHaveText('58');
        await dialog.getByRole('button', { name: /^Old jar/ }).click();
        await expect(binName(page)).toHaveText('Glass container');
        await expect.poll(() => page.locator('.freeze').evaluate(i => i.naturalWidth)).toBeGreaterThan(0);

        await page.goto('/');
        await expect(page.locator('#items-sorted')).toHaveText('58');
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('trashSeparatorHistory_v2')).length)).toBe(2);
        await page.goto(URL);
        await page.getByRole('button', { name: 'History' }).click();
        await expect(dialog.locator('.entry')).toHaveCount(3);
    });

    test('every thing of a picture has its own bin, dangerous ones first', async ({ page }) => {
        await mockAI(page, { items: [item('Milk carton', 'carton'), BATTERY] });
        await open(page);
        await scanOnce(page);
        await expect(binName(page)).toBeVisible(); // Escape before the answer would cancel the scan
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'History' }).click();
        const things = page.locator('dialog .thing');
        await expect(things).toHaveText(['AA batteryBattery collection box', 'Milk cartonYellow bin / bag (packaging)']);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/w1b-history-several.png` });
        await page.locator('dialog .entry').click();
        await expect(binName(page)).toHaveText('Battery collection box');
    });

    test('an answer keeps the country it was given for; an old entry without one follows the setting', async ({ page }) => {
        await mockAI(page);
        await page.addInitScript(key => {
            if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{ id: 'old', at: 1, thumb: '', items: [{ name: 'Old jar', category: 'glass', confidence: 1 }] }]));
        }, HISTORY_KEY);
        await open(page);
        await scanOnce(page);
        await expect(binName(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await page.evaluate(() => window.EasyBin.store.save({ region: 'us' }));
        await page.reload();
        await page.getByRole('button', { name: 'History' }).click();
        const entries = page.locator('dialog .entry');
        await expect(entries.first()).toContainText('Glass container');
        await expect(entries.first()).toContainText('Germany');
        await expect(entries.last()).toContainText('Recycling bin');
        await expect(entries.last()).not.toContainText('Germany');
        await expect(page.locator('dialog .bars')).toContainText('Glass container · Germany');
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/w1b-history-countries.png` });
        await entries.first().click();
        await expect(binName(page)).toHaveText('Glass container');
        await expect(page.locator('.answer')).toContainText('Rules for: Germany.');
        await expect(page.getByRole('button', { name: /Settings: United States/ })).toBeVisible();
    });

    test('without the rules of its country an entry is listed without a bin', async ({ browser, baseURL }) => {
        const context = await browser.newContext({ baseURL, permissions: ['camera'], serviceWorkers: 'block' }); // the worker would have a copy
        const page = await context.newPage();
        await mockAI(page);
        await page.route('**/data/countries/fr.json', route => route.abort());
        await page.addInitScript(key => localStorage.setItem(key, JSON.stringify([
            { id: 'a', at: 2, region: 'fr', thumb: '', items: [{ name: 'Jar', category: 'glass', confidence: 1 }] },
            { id: 'b', at: 1, region: '../x', thumb: '', items: [{ name: 'Can', category: 'metal', confidence: 1 }] }])), HISTORY_KEY);
        await open(page);
        await page.getByRole('button', { name: 'History' }).click();
        await expect(page.locator('dialog .thing')).toHaveText(['Jar', 'Can']);
        await page.locator('dialog .entry').first().click();
        await expect(page.locator('dialog').getByRole('alert')).toContainText('could not be loaded');
        await expect(page.locator('dialog .thing')).toHaveText(['Jar', 'Can']);
        await expect(page.locator('.answer')).toHaveCount(0);
        await context.close();
    });

    test('broken stored history does not break the page', async ({ page }) => {
        await mockAI(page);
        await page.addInitScript(key => localStorage.setItem(key, '{oops'), HISTORY_KEY);
        await open(page);
        await page.getByRole('button', { name: 'History' }).click();
        await expect(page.locator('dialog')).toContainText('Nothing yet');
    });
});

test.describe('settings, location, privacy', () => {
    const openSettings = page => page.getByRole('button', { name: /Settings:/ }).click();

    test('dialog has links, closes by button, Escape and backdrop', async ({ page }) => {
        await mockAI(page);
        await open(page);
        await openSettings(page);
        const dialog = page.getByRole('dialog', { name: 'Settings' });
        await expect(dialog.getByRole('button', { name: /Station mode/ })).toBeVisible();
        await expect(dialog.getByRole('link', { name: /Back to the current app/ })).toHaveAttribute('href', '../');
        await dialog.getByRole('button', { name: 'Close' }).click();
        await expect(dialog).toHaveCount(0);
        await openSettings(page);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await openSettings(page);
        await page.mouse.click(5, 5);
        await expect(dialog).toHaveCount(0);
    });

    test('privacy says the picture goes to an AI service, from both places', async ({ page }) => {
        await mockAI(page);
        await open(page);
        await page.getByRole('button', { name: /Pictures are sent to an AI service/ }).first().click();
        const privacy = page.getByRole('dialog', { name: 'Privacy' });
        await expect(privacy).toContainText('AI service');
        await page.keyboard.press('Escape');
        await expect(privacy).toHaveCount(0);
        await openSettings(page);
        await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: /Privacy/ }).click();
        await expect(privacy).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(privacy).toHaveCount(0);
        await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    });

    async function watchGeo(page, errorCode) {
        await page.addInitScript(code => {
            window.geoCalls = 0;
            const real = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
            navigator.geolocation.getCurrentPosition = (ok, fail, options) => {
                window.geoCalls++;
                if (code) return fail({ code });
                real(ok, fail, options);
            };
        }, errorCode);
    }

    for (const [place, coords, message, region] of [
        ['Berlin', { latitude: 52.52, longitude: 13.405 }, 'Region set to Germany.', 'Germany'],
        ['Paris', { latitude: 48.8566, longitude: 2.3522 }, 'matches no country we have a map for', 'United States']
    ]) {
        test(`location in ${place}, only on tap, nothing sent`, async ({ page, context }) => {
            await mockAI(page);
            await context.grantPermissions(['camera', 'geolocation']);
            await context.setGeolocation(coords);
            await watchGeo(page);
            await open(page, { region: 'us' });
            await openSettings(page);
            expect(await page.evaluate(() => window.geoCalls)).toBe(0);
            const sent = [];
            page.on('request', request => sent.push(request.url()));
            await page.getByRole('button', { name: 'Use my location' }).click();
            await expect(page.locator('.status')).toContainText(message);
            await expect(page.getByRole('radio', { name: region })).toBeChecked();
            // The rules of the country are read from this site; the position itself goes nowhere.
            expect(sent.filter(url => !/^http:\/\/localhost:\d+\/next\/(data\/(countries|phrases)\/[a-z]{2}\.json|core\/geo\.js)$/.test(url))).toEqual([]);
        });
    }

    for (const [code, message] of [[1, 'Location access was refused'], [2, 'could not be found']]) {
        test(`location error ${code} is explained`, async ({ page }) => {
            await mockAI(page);
            await watchGeo(page, code);
            await open(page);
            await openSettings(page);
            await page.getByRole('button', { name: 'Use my location' }).click();
            await expect(page.locator('.status')).toContainText(message);
            await expect(page.getByRole('radio', { name: 'Germany' })).toBeChecked();
        });
    }

    test('every string exists in every language', async ({ page }) => {
        await mockAI(page);
        await open(page);
        const bad = await page.evaluate(async () => {
            const { i18n } = window.EasyBin;
            const words = await Promise.all(i18n.SHIPPED.map(async code => (await fetch(`i18n/${code}.json`)).json()));
            const missing = Object.keys(words[0]).filter(key => words.some(catalogue => !catalogue[key]));
            // And the app shows each language in its own words.
            const shown = [];
            for (const code of i18n.SHIPPED) shown.push(await i18n.load(code) && i18n.t('phone.close', {}, code));
            return [...missing, ...(new Set(shown).size === i18n.SHIPPED.length ? [] : ['same words for two languages', ...shown])];
        });
        expect(bad).toEqual([]);
    });

    test('buttons and links are at least 44px', async ({ page }) => {
        await mockAI(page, { items: [BOTTLE, BATTERY] });
        await open(page);
        const small = () => page.locator('.phone button:visible, .phone a:visible, .phone .choice:visible').evaluateAll(all => all
            .map(el => [el.getAttribute('aria-label') || el.textContent.trim(), el.getBoundingClientRect()])
            .filter(([, box]) => box.width < 43.5 || box.height < 43.5).map(([label]) => label));
        await ready(page);
        expect(await small()).toEqual([]);
        await openSettings(page);
        expect(await small()).toEqual([]);
        await page.keyboard.press('Escape');
        await scanOnce(page);
        await expect(binName(page)).toBeVisible();
        expect(await small()).toEqual([]);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'History' }).click();
        expect(await small()).toEqual([]);
    });
});

/* Screenshots for the visual check: SHOTS_DIR=/somewhere npx playwright test next-phone */
test.describe('screenshots', () => {
    for (const scheme of ['light', 'dark']) {
        for (const [width, height] of [[360, 640], [390, 844], [1280, 720]]) {
            test(`every state, ${scheme} ${width}x${height}`, async ({ page, context }) => {
                test.setTimeout(90000);
                await page.setViewportSize({ width, height });
                await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
                const errors = [];
                page.on('pageerror', error => errors.push(error.message));
                const shot = async name => {
                    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${scheme}-${width}-${name}.png` });
                };
                let release;
                const replies = [
                    { wait: new Promise(r => { release = r; }), items: [PLASTIC] },
                    { items: [BATTERY] },
                    { items: [item('', 'unknown', { confidence: 0.1 })] },
                    { items: [BOTTLE, PLASTIC, BATTERY] },
                    { status: 500, body: {} },
                    { status: 429, body: { error: { code: 'rate_limited' } } },
                    { status: 429, body: { error: { code: 'daily_cap_exceeded' } } }
                ];
                await mockAI(page, ...replies);
                await open(page);
                await ready(page);
                await shot('01-start');
                await scanOnce(page);
                await expect(page.locator('.sweep')).toBeVisible();
                await shot('02-scanning');
                release();
                for (const name of ['03-answer', '04-battery', '05-unsure', '06-several']) {
                    await expect(binName(page)).toBeVisible();
                    await shot(name);
                    await page.getByRole('button', { name: 'Scan again' }).click();
                    await scanOnce(page);
                }
                for (const name of ['07-failed', '08-busy', '09-limit']) {
                    await expect(page.locator('.problem')).toBeVisible();
                    await shot(name);
                    await page.keyboard.press('Escape');
                    if (name !== '09-limit') await scanOnce(page);
                }
                await context.setOffline(true);
                await shutter(page).click();
                await shot('10-offline');
                await context.setOffline(false);
                await page.keyboard.press('Escape');
                await page.getByRole('button', { name: 'History' }).click();
                await shot('11-history');
                await page.keyboard.press('Escape');
                await page.getByRole('button', { name: /Settings:/ }).click();
                await shot('12-settings');
                await page.locator('dialog').evaluate(d => { d.scrollTop = d.scrollHeight; });
                await shot('13-settings-end');
                await page.keyboard.press('Escape');
                await page.getByRole('button', { name: /Pictures are sent/ }).click();
                await shot('14-privacy');
                expect(errors.filter(e => !/Unexpected token '<'/.test(e))).toEqual([]);
            });
        }

        test(`camera refused and empty history, ${scheme}`, async ({ page }) => {
            await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
            await mockAI(page);
            await failCamera(page, 'NotAllowedError');
            for (const [width, height] of [[360, 640], [390, 844], [1280, 720]]) {
                await page.setViewportSize({ width, height });
                await open(page);
                await expect(page.getByRole('button', { name: 'Choose a photo' })).toBeInViewport();
                if (SHOTS) await page.screenshot({ path: `${SHOTS}/${scheme}-${width}-15-denied.png` });
                await page.getByRole('button', { name: 'History' }).click();
                if (SHOTS) await page.screenshot({ path: `${SHOTS}/${scheme}-${width}-16-history-empty.png` });
                await page.keyboard.press('Escape');
            }
        });
    }
});
