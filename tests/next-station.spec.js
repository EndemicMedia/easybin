/**
 * Station layout with a fake camera whose scene the test controls and a mocked
 * AI service. No live requests.
 */
const { test, expect } = require('@playwright/test');

// Set SHOTS to a folder to get a screenshot of every state.
const SHOTS = process.env.SHOTS;
const shot = async (page, name) => {
    if (!SHOTS) return;
    const { width, height } = page.viewportSize();
    await page.screenshot({ path: `${SHOTS}/${width}x${height}-${name}.png`, animations: 'allow' });
};

const item = (name, category, extra = {}) =>
    ({ name, category, confidence: 0.95, contaminated: false, deposit: false, tip: '', ...extra });
const BOTTLE = item('Plastic bottle', 'plastic', { tip: 'Leave the cap on.' });

const reply = items => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn' })
});

/** Replaces the camera with a canvas; window.__scene chooses what it shows. */
function fakeCamera({ missing }) {
    window.__scene = 'empty';
    window.__cameraMissing = missing;
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const g = canvas.getContext('2d');
    const box = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    const paint = () => {
        box('#8d8a83', 0, 0, 1280, 720);
        box('#6f6a62', 0, 520, 1280, 200);
        box('#a5a299', 90, 90, 260, 200);
        if (window.__scene === 'bottle') {
            box('#1456a0', 590, 130, 100, 60);
            box('#dff6ee', 520, 190, 240, 420);
            box('#ffffff', 520, 340, 240, 120);
            box('#e3a878', 380, 440, 180, 110);
        } else if (window.__scene === 'can') {
            box('#f2f2f2', 700, 200, 260, 380);
            box('#b71c1c', 700, 300, 260, 160);
        }
        box(Date.now() % 200 < 100 ? '#8d8a83' : '#8e8b84', 0, 0, 4, 4); // keeps frames coming
    };
    paint();
    setInterval(paint, 50);
    let streams = [];
    window.__unplug = () => {
        window.__cameraMissing = true;
        streams.forEach(s => s.getTracks().forEach(t => t.stop()));
    };
    const devices = {
        getUserMedia: async constraints => {
            window.__constraints = constraints;
            if (window.__cameraMissing) throw new DOMException('No camera', 'NotFoundError');
            const stream = canvas.captureStream(20);
            streams.push(stream);
            return stream;
        },
        enumerateDevices: async () => [
            { kind: 'videoinput', deviceId: 'front', label: 'Front camera' },
            { kind: 'videoinput', deviceId: 'top', label: 'Top camera' }
        ],
        addEventListener() {},
        removeEventListener() {}
    };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: devices });
}

async function open(page, { settings, answer = [BOTTLE], respond, query = '', missing = false, used = 0 } = {}) {
    const calls = [];
    await page.route('https://llm.endemicmedia.com/**', async route => {
        const request = route.request();
        if (request.method() === 'OPTIONS') {
            return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
        }
        calls.push(request.postDataJSON());
        const response = respond ? await respond(calls.length) : reply(answer);
        return route.fulfill({ ...response, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.addInitScript(fakeCamera, { missing });
    await page.addInitScript(({ settings, used }) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('easybin-next-settings', JSON.stringify(settings));
        const now = new Date();
        const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
        if (used) localStorage.setItem('easybin-daily-scans', JSON.stringify({ day, used }));
    }, { settings: { language: 'en', region: 'de', ...settings }, used });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`/next/?mode=station${query}`);
    return { calls, errors };
}

// A station is a monitor: the phone project runs these tests at a monitor size too.
test.beforeEach(async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 1280, height: 800 });
});

const station = page => page.locator('.station');
const onScreen = (page, name, timeout = 10000) =>
    expect(station(page)).toHaveAttribute('data-screen', name, { timeout });
const show = (page, what) => page.evaluate(value => { window.__scene = value; }, what);
const used = page => page.evaluate(() => window.DailyLimit.used());

/** Idle, with the camera running and the empty scene learned. */
async function ready(page) {
    await expect(page.getByRole('button', { name: /Check item|Gegenstand prüfen/ })).toBeVisible();
    await page.waitForTimeout(2000);
}

const binOrder = page => page.locator('.bottom .binrow li').evaluateAll(list => list.map(li => li.dataset.bin));

async function noOverflow(page) {
    const problems = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('.station .top, .station .top button, .station .panel, .station .panel *, .station .bottom, .station .bin, .station .bin-name, .station .check-button, .station .notice')) {
            if (el.closest('svg')) continue;
            const r = el.getBoundingClientRect();
            if (r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) {
                out.push(`${el.tagName}.${el.getAttribute('class')} outside the screen`);
            }
        }
        const panel = document.querySelector('.station .panel');
        const footer = document.querySelector('.station .bottom');
        if (panel && footer) {
            const limit = footer.getBoundingClientRect().top + 1;
            for (const child of panel.querySelectorAll('h1, p, li, .countdown')) {
                if (child.getBoundingClientRect().bottom > limit) out.push(`${child.tagName} overlaps the bins: ${child.textContent.trim().slice(0, 40)}`);
            }
        }
        return out;
    });
    expect(problems).toEqual([]);
}

test('idle screen explains the station', async ({ page }) => {
    const { errors, calls } = await open(page);
    await onScreen(page, 'idle');
    await ready(page);
    await expect(page.getByRole('heading', { name: 'Where does it go?' })).toBeVisible();
    await expect(page.locator('.howto li')).toHaveCount(3);
    await expect(page.locator('.howto li svg')).toHaveCount(3);
    await expect(page.locator('.notice')).toContainText('sent to an AI service');
    for (const name of ['English', 'Deutsch', 'Italiano', 'Português']) {
        await expect(page.getByRole('button', { name })).toBeVisible();
    }
    expect(await binOrder(page)).toEqual(['de-paper', 'de-packaging', 'de-organic', 'de-residual']);
    expect(await page.locator('video').evaluate(v => v.videoWidth)).toBeGreaterThan(0);
    await noOverflow(page);
    await shot(page, 'idle');
    expect(calls).toHaveLength(0);
    expect(errors).toEqual([]);
});

test('takes one picture per item, shows the bin and resets', async ({ page }) => {
    let release;
    const held = new Promise(resolve => { release = resolve; });
    const { calls, errors } = await open(page, { respond: async n => { if (n === 1) await held; return reply([BOTTLE]); } });
    await ready(page);

    await show(page, 'bottle');
    await onScreen(page, 'hold');
    await expect(page.getByRole('heading', { name: 'Hold still' })).toBeVisible();
    await page.waitForTimeout(500);
    await shot(page, 'hold');

    await onScreen(page, 'looking');
    await shot(page, 'looking');
    release();

    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Yellow bin / bag (packaging)');
    await expect(page.locator('.item-name')).toHaveText('Plastic bottle');
    await expect(page.locator('.steps li').first()).toContainText('Empty it completely');
    await expect(page.locator('.tip')).toHaveText('Leave the cap on.');
    await expect(station(page)).toHaveCSS('background-color', 'rgb(255, 209, 0)');
    const target = page.locator('.bin.is-target');
    await expect(target).toHaveAttribute('data-bin', 'de-packaging');
    const arrow = await target.locator('.arrow').boundingBox();
    const tile = await target.boundingBox();
    expect(Math.abs(arrow.x + arrow.width / 2 - (tile.x + tile.width / 2))).toBeLessThan(3);
    expect(arrow.y + arrow.height).toBeLessThanOrEqual(tile.y + 2);
    expect(parseFloat(await page.locator('.bin-title').evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThan(60);
    await noOverflow(page);
    await shot(page, 'answer');

    expect(calls).toHaveLength(1);
    const [image, prompt] = calls[0].messages[0].content;
    expect(calls[0].model).toBe('deepseek-v4.1-flash');
    expect(image.source.media_type).toBe('image/jpeg');
    expect(prompt.text).toContain('English');
    const size = await page.evaluate(data => new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve([img.width, img.height]);
        img.src = `data:image/jpeg;base64,${data}`;
    }), image.source.data);
    expect(size).toEqual([768, 432]);

    // Back to idle after 8 s; the bottle is still there but is not scanned again.
    const shownAt = Date.now();
    await onScreen(page, 'idle', 12000);
    expect(Date.now() - shownAt).toBeGreaterThan(5000);
    await page.waitForTimeout(3000);
    expect(calls).toHaveLength(1);
    expect(await used(page)).toBe(1);

    await show(page, 'empty');
    await page.waitForTimeout(1200);
    await show(page, 'bottle');
    await onScreen(page, 'answer');
    expect(calls).toHaveLength(2);
    expect(await used(page)).toBe(2);
    expect(errors).toEqual([]);
});

test('nothing is stored about people or pictures', async ({ page }) => {
    await open(page);
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    const keys = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(keys).toEqual(['easybin-daily-scans', 'easybin-next-settings']);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('base64');
});

test('button, Space and Enter take a picture by hand', async ({ page }) => {
    const { calls } = await open(page, { settings: { station: { autoCapture: false } } });
    await ready(page);
    await show(page, 'bottle');
    await page.waitForTimeout(2500);
    expect(calls).toHaveLength(0);

    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    expect(calls).toHaveLength(1);
    await page.keyboard.press(' ');
    await page.waitForTimeout(300);
    expect(calls).toHaveLength(1); // the answer stays until it goes away

    await onScreen(page, 'idle', 12000);
    await page.keyboard.press(' ');
    await onScreen(page, 'answer');
    expect(calls).toHaveLength(2);
    await onScreen(page, 'idle', 12000);
    await page.keyboard.press('Enter');
    await onScreen(page, 'answer');
    expect(calls).toHaveLength(3);
});

test('a hand-taken picture is not repeated automatically', async ({ page }) => {
    const { calls } = await open(page);
    await ready(page);
    await show(page, 'bottle');
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await onScreen(page, 'idle', 12000);
    await page.waitForTimeout(2500);
    expect(calls).toHaveLength(1);
});

test('language buttons change the station and the request', async ({ page }) => {
    const { calls } = await open(page, { answer: [item('Bottiglia', 'plastic')] });
    await ready(page);
    for (const [name, heading] of [['Deutsch', 'Wo gehört das hin?'], ['Português', 'Onde jogar?'], ['Italiano', 'Dove si butta?']]) {
        await page.getByRole('button', { name }).click();
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        await noOverflow(page);
        await shot(page, `idle-${await page.evaluate(() => document.documentElement.lang)}`);
    }
    await expect(page.getByRole('button', { name: 'Italiano' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Controlla oggetto' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Bidone o sacco giallo (imballaggi)');
    expect(calls[0].messages[0].content[1].text).toContain('Italian');
    await noOverflow(page);
    await shot(page, 'answer-it');
    await page.getByRole('button', { name: 'Deutsch' }).click();
    await expect(page.locator('.bin-title')).toHaveText('Gelbe Tonne / Gelber Sack');
    await noOverflow(page);
});

test('operator opens setup by holding the logo and changes the station', async ({ page }) => {
    const { calls } = await open(page);
    await ready(page);
    const logo = page.getByTestId('logo');

    // A short press does nothing.
    await logo.hover();
    await page.mouse.down();
    await page.waitForTimeout(500);
    await page.mouse.up();
    await page.waitForTimeout(1800);
    await onScreen(page, 'idle');

    await page.mouse.down();
    await onScreen(page, 'setup', 5000);
    await page.mouse.up();
    const setup = page.getByRole('dialog', { name: 'Station setup' });
    await expect(setup.locator('select[name="camera"] option')).toHaveText(['Automatic', 'Front camera', 'Top camera']);
    await shot(page, 'setup');

    // Glass exists here, organic does not; rename, recolour and reorder.
    await setup.locator('li[data-bin="de-glass"] input[type="checkbox"]').check();
    await setup.locator('li[data-bin="de-organic"] input[type="checkbox"]').uncheck();
    await setup.locator('li[data-bin="de-packaging"] input[type="text"]').fill('Sacks');
    await setup.locator('li[data-bin="de-packaging"] input[type="color"]').fill('#003366');
    await setup.locator('li[data-bin="de-packaging"] [data-move="left"]').click();
    await setup.locator('li[data-bin="de-glass"] [data-move="left"]').click();
    await setup.locator('select[name="camera"]').selectOption('top');
    await setup.locator('select[name="sensitivity"]').selectOption('high');
    await setup.locator('select[name="language"]').selectOption('de');
    await setup.getByRole('button', { name: 'Save' }).click();

    await onScreen(page, 'idle');
    await expect(page.getByRole('heading', { name: 'Wo gehört das hin?' })).toBeVisible();
    expect(await binOrder(page)).toEqual(['de-packaging', 'de-paper', 'de-glass', 'de-residual']);
    await expect(page.locator('.bin[data-bin="de-packaging"]')).toHaveText('Sacks');
    await expect(page.locator('.bin[data-bin="de-packaging"]')).toHaveCSS('background-color', 'rgb(0, 51, 102)');
    await expect(page.locator('.bin[data-bin="de-packaging"]')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect.poll(() => page.evaluate(() => window.__constraints.video.deviceId)).toEqual({ exact: 'top' });
    const saved = await page.evaluate(() => window.EasyBin.store.settings());
    expect(saved.station.sensitivity).toBe('high');
    expect(saved.language).toBe('de');

    // Still there after a restart, and used for the answer.
    await page.reload();
    await ready(page);
    expect(await binOrder(page)).toEqual(['de-packaging', 'de-paper', 'de-glass', 'de-residual']);
    await page.getByRole('button', { name: 'Gegenstand prüfen' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Sacks');
    await expect(station(page)).toHaveCSS('background-color', 'rgb(0, 51, 102)');
    await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'de-packaging');
    await noOverflow(page);
    await shot(page, 'answer-custom');
    expect(calls).toHaveLength(1);
});

test('setup opens from the address, can be cancelled and follows the region', async ({ page }) => {
    const { calls } = await open(page, { query: '&setup=1' });
    await onScreen(page, 'setup');
    const setup = page.getByRole('dialog');
    await setup.locator('select[name="region"]').selectOption('br');
    await expect(setup.locator('.binrow li')).toHaveCount(6);
    await shot(page, 'setup-br');
    for (const box of await setup.locator('.bin-editor input[type="checkbox"]').all()) await box.uncheck();
    await expect(setup.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(setup.getByRole('alert')).toHaveText('Choose at least one bin.');

    // No pictures while the operator works here.
    await page.waitForTimeout(1500);
    await show(page, 'bottle');
    await page.waitForTimeout(2500);
    expect(calls).toHaveLength(0);

    await page.keyboard.press('Escape');
    await onScreen(page, 'idle');
    expect(await binOrder(page)).toEqual(['de-paper', 'de-packaging', 'de-organic', 'de-residual']);
});

test('six bins of a region stay in one row in their order', async ({ page }) => {
    await open(page, { settings: { region: 'br' }, answer: [item('Jar', 'glass')] });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    const tops = await page.locator('.bottom .binrow li').evaluateAll(list => list.map(li => Math.round(li.getBoundingClientRect().top)));
    expect(tops).toHaveLength(6);
    expect(new Set(tops).size).toBe(1);
    await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'br-glass');
    await noOverflow(page);
    await shot(page, 'answer-br');
});

test('says clearly when the bin is not at this station', async ({ page }) => {
    await open(page, { answer: [item('AA battery', 'battery'), item('Newspaper', 'paper')] });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.not-here')).toHaveText('No bin for this here');
    await expect(page.locator('.lead')).toHaveText('Take it to');
    await expect(page.locator('.bin-title')).toHaveText('Battery collection box');
    await expect(page.locator('.steps li').first()).toContainText('Never put it in a household bin');
    await expect(page.locator('.also')).toContainText('Newspaper → Paper bin (blue)');
    await expect(page.locator('.bin.is-target')).toHaveCount(0);
    await expect(page.locator('.arrow')).toHaveCount(0);
    await noOverflow(page);
    await shot(page, 'not-here');
});

test('says when it is not sure', async ({ page }) => {
    await open(page, { answer: [item('', 'unknown')] });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'unsure');
    await expect(page.getByRole('heading', { name: 'Not sure' })).toBeVisible();
    await noOverflow(page);
    await shot(page, 'unsure');
    await onScreen(page, 'idle', 10000);
});

for (const [name, response, screen, heading] of [
    ['busy', { status: 429, contentType: 'application/json', body: '{"error":{"code":"rate_limited"}}' }, 'busy', 'Busy right now'],
    ['failed', { status: 200, contentType: 'application/json', body: '{"content":[{"type":"text","text":"no json"}]}' }, 'failed', 'That did not work']
]) {
    test(`${name} error recovers by itself and is not counted`, async ({ page }) => {
        const { calls } = await open(page, { respond: () => response });
        await ready(page);
        await show(page, 'bottle');
        await onScreen(page, screen);
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        await noOverflow(page);
        await shot(page, screen);
        await onScreen(page, 'idle', 12000);
        await page.waitForTimeout(3000);
        expect(calls).toHaveLength(1); // no retry loop on the same item
        expect(await used(page)).toBe(0);
    });
}

test('shows when the connection is gone and comes back', async ({ page, context }) => {
    const { calls } = await open(page);
    await ready(page);
    await context.setOffline(true);
    await onScreen(page, 'offline');
    await expect(page.getByRole('heading', { name: 'No internet connection' })).toBeVisible();
    await noOverflow(page);
    await shot(page, 'offline');
    await show(page, 'can');
    await page.keyboard.press(' ');
    await page.waitForTimeout(2500);
    expect(calls).toHaveLength(0);
    await show(page, 'empty');
    await context.setOffline(false);
    await onScreen(page, 'idle');
});

test('camera missing is explained and recovers', async ({ page }) => {
    const { calls } = await open(page, { missing: true });
    await onScreen(page, 'noCamera');
    await expect(page.getByRole('heading', { name: 'The camera is not available' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check item' })).toHaveCount(0);
    await noOverflow(page);
    await shot(page, 'no-camera');
    await page.evaluate(() => { window.__cameraMissing = false; });
    await onScreen(page, 'idle', 12000);
    await expect(page.getByRole('button', { name: 'Check item' })).toBeVisible();
    await page.waitForTimeout(2000);

    // Unplugged while running.
    await page.evaluate(() => window.__unplug());
    await onScreen(page, 'noCamera', 10000);
    await page.evaluate(() => { window.__cameraMissing = false; });
    await onScreen(page, 'idle', 12000);
    await page.waitForTimeout(3000);
    await onScreen(page, 'idle');
    expect(calls).toHaveLength(0);
});

test('daily limit of this browser is explained and stops pictures', async ({ page }) => {
    const { calls } = await open(page, { used: 49 });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer'); // the last one is still answered
    await onScreen(page, 'limit', 12000);
    await expect(page.getByRole('heading', { name: 'No more checks today' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check item' })).toHaveCount(0);
    await noOverflow(page);
    await shot(page, 'limit');
    await show(page, 'can');
    await page.keyboard.press(' ');
    await page.waitForTimeout(2500);
    expect(calls).toHaveLength(1);
});

test('limit reported by the service shows the limit screen', async ({ page }) => {
    const { calls } = await open(page, {
        respond: () => ({ status: 429, contentType: 'application/json', body: '{"error":{"code":"daily_cap_exceeded"}}' })
    });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'limit');
    await page.waitForTimeout(3000);
    await onScreen(page, 'limit');
    expect(calls).toHaveLength(1);
});

test('pauses while the tab is hidden', async ({ page }) => {
    const { calls } = await open(page);
    await ready(page);
    const hidden = value => page.evaluate(v => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
        document.dispatchEvent(new Event('visibilitychange'));
    }, value);
    await hidden(true);
    await show(page, 'bottle');
    await page.waitForTimeout(3000);
    expect(calls).toHaveLength(0);
    await hidden(false);
    await onScreen(page, 'answer');
    expect(calls).toHaveLength(1);
});

test('fits a portrait screen', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1080, height: 1920 });
    let n = 0;
    const answers = [[BOTTLE], [item('Car battery', 'battery')]];
    await open(page, { respond: () => reply(answers[n++]) });
    await ready(page);
    await noOverflow(page);
    await shot(page, 'idle');
    await show(page, 'bottle');
    await onScreen(page, 'hold');
    await shot(page, 'hold');
    await onScreen(page, 'answer');
    await noOverflow(page);
    await shot(page, 'answer');
    await onScreen(page, 'idle', 12000);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await noOverflow(page);
    await shot(page, 'not-here');
    await page.goto('/next/?mode=station&setup=1');
    await onScreen(page, 'setup');
    await shot(page, 'setup');
});
