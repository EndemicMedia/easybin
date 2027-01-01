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
    ({ name, category, confidence: 0.95, contaminated: false, deposit: false, ...extra });
const BOTTLE = item('Plastic bottle', 'plastic');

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
    page.on('console', message => /Content Security Policy/.test(message.text()) && errors.push(message.text()));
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
        const label = el => `${el.tagName}.${el.getAttribute('class')} "${el.textContent.trim().slice(0, 40)}"`;
        const inside = (el, box, name) => {
            const r = el.getBoundingClientRect();
            if (r.width && (r.left < box.left - 1 || r.top < box.top - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1)) {
                out.push(`${label(el)} outside ${name}`);
            }
        };
        const all = selector => [...document.querySelectorAll(selector)].filter(el => !el.closest('svg'));
        const screen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
        for (const el of all('.station .top, .station .top button, .station .panel, .station .bottom, .station .bin, .station .notice')) inside(el, screen, 'the screen');
        for (const el of all('.station .panel *')) inside(el, el.closest('.panel').getBoundingClientRect(), 'the panel');
        for (const el of all('.station .plate, .station .plate *')) inside(el, el.closest('.camera').getBoundingClientRect(), 'the picture');
        for (const el of all('.station .bin-name')) inside(el, el.parentElement.getBoundingClientRect(), 'its bin');
        for (const el of all('.station .panel, .station .bin, .station .bin-name, .station .notice, .station .check-button, .station .choices button')) {
            if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) out.push(`${label(el)} is cut off`);
        }
        const apart = (list, name) => list.forEach((a, i) => list.slice(i + 1).forEach(b => {
            const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
            if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${label(a)} overlaps ${label(b)} (${name})`);
        }));
        apart(all('.station .top, .station .camera, .station .panel, .station .bottom'), 'areas');
        apart(all('.station .panel > :not(.countdown)'), 'panel');
        apart(all('.station .bottom .bin'), 'bins');
        return out;
    });
    expect(problems).toEqual([]);
}

const videoTime = page => page.locator('.camera video').evaluate(v => v.currentTime);
const area = page => page.locator('.camera').evaluate(el => {
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map(Math.round);
});

/**
 * The picture area is really visible. kind: 'live' (the camera plays), 'frozen'
 * (the judged picture) or 'none' (no camera: a placeholder of the same size).
 */
async function pictureVisible(page, kind) {
    const seen = await page.locator('.camera').evaluate(el => {
        const r = el.getBoundingClientRect();
        let opacity = 1;
        for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
        const at = (x, y) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
        const spots = [at(.5, .5), at(.1, .1), at(.9, .1), at(.9, .5)];
        return {
            width: r.width / innerWidth,
            height: r.height / innerHeight,
            opacity,
            visibility: getComputedStyle(el).visibility,
            // What a person sees in the middle and near the edges, not what is in the page somewhere.
            top: [...new Set(spots.map(spot => (el.contains(spot) ? spot.closest('.guide') ? 'VIDEO' : spot.closest('.no-picture') ? 'PLACEHOLDER' : spot.tagName : 'covered')))]
        };
    });
    expect(seen.width).toBeGreaterThan(0.25);
    expect(seen.height).toBeGreaterThan(0.25);
    expect(seen.opacity).toBe(1);
    expect(seen.visibility).toBe('visible');
    expect(seen.top).toEqual([{ live: 'VIDEO', frozen: 'IMG', none: 'PLACEHOLDER' }[kind]]);
    const picture = page.locator('.camera img.frozen');
    if (kind === 'frozen') {
        // Only the marked part of the 1280x720 camera picture: narrower than the whole, never more than 768.
        await expect.poll(() => picture.evaluate(img => img.complete && img.naturalWidth)).toBeGreaterThan(200);
        expect(await picture.evaluate(img => Math.max(img.naturalWidth, img.naturalHeight))).toBeLessThanOrEqual(768);
        const size = await picture.boundingBox();
        expect(size.width * size.height).toBeGreaterThan(0.06 * page.viewportSize().width * page.viewportSize().height);
    } else {
        await expect(picture).toHaveCount(0);
    }
    if (kind !== 'none') {
        // The camera goes on behind the frozen picture too.
        const before = await videoTime(page);
        expect(await page.locator('.camera video').evaluate(v => !v.paused && v.videoWidth > 0)).toBe(true);
        await expect.poll(() => videoTime(page), { timeout: 3000 }).toBeGreaterThan(before);
    }
}

/** The operator sees the camera in the setup, which covers the rest of the screen. */
async function previewPlays(page) {
    const video = page.locator('.setup video');
    const box = await video.boundingBox();
    expect(box.width).toBeGreaterThan(0.15 * page.viewportSize().width);
    await expect.poll(() => video.evaluate(v => v.videoWidth)).toBeGreaterThan(0);
    const before = await video.evaluate(v => v.currentTime);
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(before);
}

/** Everything that must be true on every screen. */
async function goodScreen(page, kind) {
    await noOverflow(page);
    await pictureVisible(page, kind);
}

const ALL = { languages: ['en', 'de', 'it', 'pt'] };

test('idle screen explains the station', async ({ page }) => {
    const { errors, calls } = await open(page, { settings: { station: ALL } });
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
    await goodScreen(page, 'live');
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
    await goodScreen(page, 'live');
    await shot(page, 'hold');

    await onScreen(page, 'looking');
    await goodScreen(page, 'frozen');
    await shot(page, 'looking');
    release();

    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Yellow bin / bag (packaging)');
    await expect(page.locator('.item-name')).toHaveText('Plastic bottle');
    await expect(page.locator('.steps li').first()).toContainText('Empty it completely');
    await expect(page.locator('.tip')).toHaveCount(0);
    await expect(page.locator('.panel.answer')).toHaveCSS('background-color', 'rgb(255, 209, 0)');
    const target = page.locator('.bin.is-target');
    await expect(target).toHaveAttribute('data-bin', 'de-packaging');
    const arrow = await target.locator('.arrow').boundingBox();
    const tile = await target.boundingBox();
    expect(Math.abs(arrow.x + arrow.width / 2 - (tile.x + tile.width / 2))).toBeLessThan(3);
    expect(arrow.y + arrow.height).toBeLessThanOrEqual(tile.y + 2);
    expect(parseFloat(await page.locator('.bin-title').evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThan(60);
    await goodScreen(page, 'frozen');
    await shot(page, 'answer');

    expect(calls).toHaveLength(1);
    const [image, prompt] = calls[0].messages[0].content;
    expect(calls[0].model).toBe('deepseek-v4.1-flash');
    expect(image.source.media_type).toBe('image/jpeg');
    expect(prompt.text).toBe('What is being thrown away?');
    expect(calls[0].system).toContain('English');
    const size = await page.evaluate(data => new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve([img.width, img.height]);
        img.src = `data:image/jpeg;base64,${data}`;
    }), image.source.data);
    expect(Math.max(...size)).toBeLessThanOrEqual(768);
    expect(size).not.toEqual([768, 432]); // not the whole camera picture

    // Back to idle after 8 s; the bottle is still there but is not scanned again.
    const shownAt = Date.now();
    await onScreen(page, 'idle', 12000);
    expect(Date.now() - shownAt).toBeGreaterThan(5000);
    await goodScreen(page, 'live');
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

test('Check item keeps the picture in place through two scans', async ({ page }) => {
    test.setTimeout(90000); // it waits for the texts that appear after 8 and 18 s
    const answers = [[BOTTLE], [item('Tin can', 'metal')]];
    const release = [];
    const { calls, errors } = await open(page, {
        settings: { station: { autoCapture: false } },
        respond: async n => { await new Promise(resolve => { release[n] = resolve; }); return reply(answers[n - 1]); }
    });
    await ready(page);
    const place = await area(page);
    // Which item is in the frozen picture: the colour in the middle of the bottle's label, or of the can.
    // x and y are shares of the sent picture.
    const colourAt = (x, y) => page.locator('img.frozen').evaluate((img, [x, y]) => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const g = canvas.getContext('2d');
        g.drawImage(img, 0, 0);
        return [...g.getImageData(x * img.naturalWidth, y * img.naturalHeight, 1, 1).data].slice(0, 3);
    }, [x, y]);
    // The label of the bottle (white) is in the middle of the marked part, the can right of it.
    const LABEL = [.5, .55];

    // First scan. The answer takes long: the person sees their picture and that it goes on.
    await show(page, 'bottle');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'looking', 1000);
    await goodScreen(page, 'frozen');
    expect(await area(page)).toEqual(place);
    await expect(page.locator('.plate')).toContainText('Looking…');
    await expect(page.locator('.panel')).toContainText('You can lower the item now');
    await expect(page.locator('.plate .bar')).toBeVisible();
    const progress = () => page.locator('.plate .bar span').evaluate(el => el.getBoundingClientRect().width);
    const early = await progress();
    await show(page, 'can'); // moving the item away does not change the picture
    await expect(page.locator('.panel')).toContainText('Still checking', { timeout: 11000 });
    await onScreen(page, 'looking');
    await goodScreen(page, 'frozen');
    expect(await progress()).toBeGreaterThan(early);
    expect(await area(page)).toEqual(place);
    expect(Math.min(...await colourAt(...LABEL))).toBeGreaterThan(240);
    await shot(page, 'looking-long');
    await expect(page.locator('.panel')).toContainText('takes a little longer', { timeout: 13000 });
    await goodScreen(page, 'frozen');
    release[1]();

    await onScreen(page, 'answer');
    await goodScreen(page, 'frozen');
    expect(await area(page)).toEqual(place);
    await expect(page.locator('.item-name')).toHaveText('Plastic bottle');
    expect(Math.min(...await colourAt(...LABEL))).toBeGreaterThan(240);

    await onScreen(page, 'idle', 12000);
    await goodScreen(page, 'live');
    expect(await area(page)).toEqual(place);

    // Second scan with another item.
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'looking', 1000);
    await goodScreen(page, 'frozen');
    await page.waitForTimeout(1500);
    release[2]();
    await onScreen(page, 'answer');
    await goodScreen(page, 'frozen');
    await expect(page.locator('.item-name')).toHaveText('Tin can');
    const [red, green] = await colourAt(.85, .55);
    expect(red).toBeGreaterThan(150);
    expect(green).toBeLessThan(70);
    await onScreen(page, 'idle', 12000);
    await goodScreen(page, 'live');
    expect(await area(page)).toEqual(place);
    expect(calls).toHaveLength(2);
    expect(errors).toEqual([]);
});

test('after an unclear picture or an error the camera is back and Check item works again', async ({ page }) => {
    const responses = [
        reply([item('', 'unknown')]),
        { status: 200, contentType: 'application/json', body: '{"content":[{"type":"text","text":"no json"}]}' },
        { status: 429, contentType: 'application/json', body: '{"error":{"code":"rate_limited"}}' },
        reply([BOTTLE])
    ];
    const { calls } = await open(page, {
        respond: async n => { await new Promise(resolve => setTimeout(resolve, 1200)); return responses[n - 1]; }
    });
    await ready(page);
    const place = await area(page);
    for (const name of ['unsure', 'failed', 'busy', 'answer']) {
        await page.getByRole('button', { name: 'Check item' }).click();
        await onScreen(page, 'looking', 1000);
        await pictureVisible(page, 'frozen');
        await onScreen(page, name);
        await goodScreen(page, name === 'answer' ? 'frozen' : 'live');
        expect(await area(page)).toEqual(place);
    }
    expect(calls).toHaveLength(4);
});

test('a paused video starts again', async ({ page }) => {
    await open(page);
    await ready(page);
    await page.locator('.camera video').evaluate(v => v.pause());
    await expect.poll(() => page.locator('.camera video').evaluate(v => v.paused), { timeout: 5000 }).toBe(false);
    await goodScreen(page, 'live');
});

test('dirt is advice here, not another bin and not a question', async ({ page }) => {
    await open(page, { answer: [item('Yoghurt tub', 'plastic', { contaminated: true })] });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Yellow bin / bag (packaging)');
    await expect(page.locator('.tip')).toHaveText('Only if it is empty. Otherwise: Residual waste.');
    await expect(page.locator('.panel button')).toHaveCount(0);
    await goodScreen(page, 'frozen');
    await shot(page, 'answer-dirty');
});

test('long names, many bins and long advice still fit', async ({ page }) => {
    const bins = ['de-paper', 'de-packaging', 'de-glass', 'de-deposit', 'de-organic', 'de-residual', 'de-battery', 'de-electronics', 'de-hazardous', 'de-textile'].map(id => ({ id, enabled: true }));
    await open(page, {
        settings: { language: 'de', station: { bins: { de: bins } } },
        answer: [
            item('Elektrische Zahnbürste mit Ladestation und Netzteil', 'textile', { contaminated: true }),
            item('Glasflasche', 'glass'), item('Zeitung', 'paper'), item('Joghurtbecher', 'plastic'), item('Bananenschale', 'organic')
        ]
    });
    await ready(page);
    await goodScreen(page, 'live');
    await shot(page, 'idle-ten-bins');
    await page.getByRole('button', { name: 'Gegenstand prüfen' }).click();
    await onScreen(page, 'answer');
    await goodScreen(page, 'frozen');
    await shot(page, 'answer-long');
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
    const { calls } = await open(page, { settings: { station: ALL }, answer: [item('Bottiglia', 'plastic')] });
    await ready(page);
    for (const [name, heading] of [['Deutsch', 'Wo gehört das hin?'], ['Português', 'Onde jogar?'], ['Italiano', 'Dove si butta?']]) {
        await page.getByRole('button', { name }).click();
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        await goodScreen(page, 'live');
        await shot(page, `idle-${await page.evaluate(() => document.documentElement.lang)}`);
    }
    await expect(page.getByRole('button', { name: 'Italiano' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Controlla oggetto' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Bidone o sacco giallo (imballaggi)');
    expect(calls[0].system).toContain('Italian');
    await goodScreen(page, 'frozen');
    await shot(page, 'answer-it');
    await page.getByRole('button', { name: 'Deutsch' }).click();
    await expect(page.locator('.bin-title')).toHaveText('Gelbe Tonne / Gelber Sack');
    await goodScreen(page, 'frozen');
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
    await previewPlays(page);
    await shot(page, 'setup');

    // Glass exists here, organic does not; rename, recolour and reorder.
    await setup.locator('li[data-bin="de-glass"] input[type="checkbox"]').check();
    await setup.locator('li[data-bin="de-organic"] input[type="checkbox"]').uncheck();
    await setup.locator('li[data-bin="de-packaging"] input[type="text"]').fill('Sacks');
    await setup.locator('li[data-bin="de-packaging"] input[type="color"]').fill('#003366');
    await setup.locator('li[data-bin="de-packaging"] [data-move="left"]').click();
    await setup.locator('li[data-bin="de-glass"] [data-move="left"]').click();
    await setup.locator('select[name="camera"]').selectOption('top');
    await expect.poll(() => page.evaluate(() => window.__constraints.video.deviceId)).toEqual({ exact: 'top' });
    await previewPlays(page); // the chosen camera is shown before it is saved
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
    await expect(page.locator('.panel.answer')).toHaveCSS('background-color', 'rgb(0, 51, 102)');
    await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'de-packaging');
    await goodScreen(page, 'frozen');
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
    await goodScreen(page, 'live');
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
    await goodScreen(page, 'frozen');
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
    await goodScreen(page, 'frozen');
    await shot(page, 'not-here');
});

test('says when it is not sure', async ({ page }) => {
    await open(page, { answer: [item('', 'unknown')] });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'unsure');
    await expect(page.getByRole('heading', { name: 'Not sure' })).toBeVisible();
    await goodScreen(page, 'live');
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
        await goodScreen(page, 'live');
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
    await goodScreen(page, 'live');
    await shot(page, 'offline');
    await show(page, 'can');
    await page.keyboard.press(' ');
    await page.waitForTimeout(2500);
    expect(calls).toHaveLength(0);
    await show(page, 'empty');
    await context.setOffline(false);
    await onScreen(page, 'idle');
    await goodScreen(page, 'live');
});

test('camera missing is explained and recovers', async ({ page }) => {
    const { calls } = await open(page, { missing: true });
    await onScreen(page, 'noCamera');
    await expect(page.getByRole('heading', { name: 'The camera is not available' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check item' })).toHaveCount(0);
    await goodScreen(page, 'none');
    await shot(page, 'no-camera');
    await page.evaluate(() => { window.__cameraMissing = false; });
    await onScreen(page, 'idle', 12000);
    await expect(page.getByRole('button', { name: 'Check item' })).toBeVisible();
    await goodScreen(page, 'live');
    await page.waitForTimeout(2000);

    // Unplugged while running.
    await page.evaluate(() => window.__unplug());
    await onScreen(page, 'noCamera', 10000);
    await page.evaluate(() => { window.__cameraMissing = false; });
    await onScreen(page, 'idle', 12000);
    await page.waitForTimeout(3000);
    await onScreen(page, 'idle');
    await goodScreen(page, 'live');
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
    await goodScreen(page, 'live');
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
    await goodScreen(page, 'live');
    await shot(page, 'idle');
    await show(page, 'bottle');
    await onScreen(page, 'hold');
    await shot(page, 'hold');
    await onScreen(page, 'answer');
    await goodScreen(page, 'frozen');
    await shot(page, 'answer');
    await onScreen(page, 'idle', 12000);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await goodScreen(page, 'frozen');
    await shot(page, 'not-here');
    await page.goto('/next/?mode=station&setup=1');
    await onScreen(page, 'setup');
    await previewPlays(page);
    await shot(page, 'setup');
});

test('new countries: chosen in setup, and "ask locally" is no bin that is missing here', async ({ page }) => {
    await open(page, { query: '&setup=1', answer: [item('Paint can', 'hazardous')] });
    const setup = page.getByRole('dialog');
    await setup.locator('select[name="region"]').selectOption({ label: 'Norway' });
    await expect(setup.locator('.binrow li')).toHaveCount(7);
    await expect(setup).toContainText('Rules may differ by town.');
    await shot(page, 'setup-no');
    await setup.locator('select[name="region"]').selectOption({ label: 'Belgium' });
    await setup.getByRole('button', { name: 'Save' }).click();
    await ready(page);
    await noOverflow(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Ask locally');
    await expect(page.locator('.not-here')).toHaveCount(0);
    await expect(page.locator('.lead')).toHaveCount(0);
    await expect(page.locator('.steps')).toContainText('Never put it in a household bin.');
    await noOverflow(page);
    await shot(page, 'answer-ask');
});

/* ---------- the operator screen is not for the public (B5, B8) ---------- */

const address = page => page.evaluate(() => location.search + location.hash);
const setupDialog = page => page.getByRole('dialog', { name: 'Station setup' });
const gate = page => page.getByRole('dialog', { name: 'Enter the PIN' });

async function typePin(page, digits) {
    for (const digit of digits) await gate(page).getByRole('button', { name: digit, exact: true }).click();
    await gate(page).getByRole('button', { name: 'OK' }).click();
}

async function holdLogo(page) {
    await page.getByTestId('logo').hover();
    await page.mouse.down();
    await page.waitForTimeout(2300);
    await page.mouse.up();
}

test('after Save or Cancel a reload shows the station, not the setup', async ({ page }) => {
    await open(page, { query: '&setup=1' });
    await setupDialog(page).getByRole('button', { name: 'Save' }).click();
    await onScreen(page, 'idle');
    expect(await address(page)).toBe('?mode=station');
    await page.reload();
    await ready(page);
    await onScreen(page, 'idle');

    await page.goto('/next/?mode=station&setup=1');
    await setupDialog(page).getByRole('button', { name: 'Cancel' }).click();
    await onScreen(page, 'idle');
    expect(await address(page)).toBe('?mode=station');
});

test('a PIN guards the logo, ?setup=1 and leaving, and wrong tries make it wait', async ({ page }) => {
    await page.clock.install();
    const { errors } = await open(page, { query: '&setup=1' });
    await setupDialog(page).locator('input[name="pin"]').fill('12');
    await expect(setupDialog(page).getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(setupDialog(page)).toContainText('not someone with access to this browser');
    await setupDialog(page).locator('input[name="pin"]').fill('4711');
    await setupDialog(page).getByRole('button', { name: 'Save' }).click();
    await onScreen(page, 'idle');
    const saved = await page.evaluate(() => localStorage.getItem('easybin-next-settings'));
    expect(saved).not.toContain('4711');
    expect(JSON.parse(saved).station.pin).toEqual({ salt: expect.stringMatching(/^[0-9a-f]{32}$/), hash: expect.stringMatching(/^[0-9a-f]{64}$/) });

    await holdLogo(page);
    await onScreen(page, 'pin');
    await expect(setupDialog(page)).toHaveCount(0);
    await shot(page, 'pin');
    await page.keyboard.press('Escape');
    await onScreen(page, 'idle');

    await page.goto('/next/?mode=station&setup=1');
    await onScreen(page, 'pin');
    await expect(setupDialog(page)).toHaveCount(0);
    for (let i = 0; i < 5; i++) {
        await typePin(page, '0000');
        await expect(gate(page).getByRole('alert')).toContainText(i < 4 ? 'Wrong PIN' : 'Too many tries');
    }
    await expect(gate(page).getByRole('button', { name: 'OK' })).toBeDisabled();
    await page.reload(); // waiting cannot be skipped by a reload
    await expect(gate(page).getByRole('alert')).toContainText('Too many tries');
    await page.clock.fastForward(61000);
    await expect(gate(page).getByRole('alert')).toHaveText('');
    await page.keyboard.type('4711');
    await page.keyboard.press('Enter');
    await onScreen(page, 'setup');

    // Leaving asks again; cancel goes back to the setup.
    await setupDialog(page).getByRole('button', { name: 'Leave station mode' }).click();
    await onScreen(page, 'pin');
    await gate(page).getByRole('button', { name: 'Cancel' }).click();
    await onScreen(page, 'setup');
    await setupDialog(page).getByRole('button', { name: 'Leave station mode' }).click();
    await typePin(page, '4711');
    await expect(page.locator('.station')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('the setup opens by keyboard', async ({ page }) => {
    await open(page);
    await ready(page);
    const logo = page.getByRole('button', { name: /station setup/ });
    await logo.focus();
    await page.keyboard.press('Enter'); // a press is not a hold
    await page.waitForTimeout(2200);
    await onScreen(page, 'idle');
    await page.keyboard.down('Enter');
    await onScreen(page, 'setup', 4000);
    await page.keyboard.up('Enter');
    await page.keyboard.press('Escape');
    await onScreen(page, 'idle');
    await page.keyboard.press('F2');
    await onScreen(page, 'setup', 1000);
});

/* ---------- only what is inside the corner marks is sent (B10) ---------- */

for (const [shape, width, height] of [['wide', 1920, 1080], ['tall', 1080, 1920]]) {
    test(`only the marked part of the camera picture is sent, ${shape} screen`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        const { calls } = await open(page);
        await ready(page);
        // Where the marks are, in camera pixels: the video covers its box and is mirrored.
        const marked = await page.evaluate(() => {
            const video = document.querySelector('.camera video');
            const view = video.getBoundingClientRect();
            const marks = document.querySelector('.station .guide').getBoundingClientRect();
            const scale = Math.max(view.width / 1280, view.height / 720);
            return { width: marks.width * 1.1 / scale, height: Math.min(720, marks.height * 1.1 / scale) };
        });
        await page.getByRole('button', { name: 'Check item' }).click();
        await onScreen(page, 'answer');
        const data = calls[0].messages[0].content[0].source.data;
        const size = await page.evaluate(source => new Promise(resolve => {
            const img = new Image();
            img.onload = () => resolve([img.width, img.height]);
            img.src = `data:image/jpeg;base64,${source}`;
        }), data);
        const scale = Math.min(1, 768 / Math.max(marked.width, marked.height));
        expect(Math.abs(size[0] - marked.width * scale)).toBeLessThan(4);
        expect(Math.abs(size[1] - marked.height * scale)).toBeLessThan(4);
        expect(size[0]).toBeLessThan(1280);
        // The picture on screen is the one that was sent, shown whole.
        const picture = page.locator('img.frozen');
        expect(await picture.getAttribute('src')).toBe(`data:image/jpeg;base64,${data}`);
        await expect(picture).toHaveCSS('object-fit', 'contain');
    });
}

/* ---------- the answer (B9) ---------- */

test('dangerous things come first and are never only in "Also"', async ({ page }) => {
    await open(page, { settings: { region: 'at' }, answer: [item('Newspaper', 'paper'), item('Bleach bottle', 'plastic', { kind: 'cleaner' }), item('AA battery', 'battery')] });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.item-name')).toHaveText('Bleach bottle');
    await expect(page.locator('.tip')).toContainText('completely empty');
    await expect(page.locator('.danger')).toContainText('AA battery');
    await expect(page.locator('.danger')).toContainText('Never put it in a household bin');
    await expect(page.locator('.also')).toContainText('Newspaper');
    await expect(page.locator('.also')).not.toContainText('battery');
    await goodScreen(page, 'frozen');
    await shot(page, 'answer-danger');
});

test('the name printed on the bin is shown, and touching holds the answer', async ({ page }) => {
    await page.clock.install();
    await open(page, { settings: { region: 'at', station: { autoCapture: false } } });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await expect(page.locator('.printed')).toHaveText('On the bin: Gelbe Tonne');
    const countdown = page.locator('.countdown');
    const ms = parseFloat(await countdown.evaluate(el => getComputedStyle(el).animationDuration)) * 1000;
    expect(ms).toBeGreaterThanOrEqual(8000);
    expect(ms).toBeLessThanOrEqual(14000);
    await page.locator('.panel.answer').hover();
    await page.mouse.down();
    await expect(countdown).toHaveCSS('animation-play-state', 'paused');
    await page.waitForTimeout(500); // the timer is stopped right after the next paint
    await page.clock.fastForward(30000);
    await onScreen(page, 'answer');
    await page.mouse.up();
    await page.clock.fastForward(15000);
    await onScreen(page, 'idle');
});

/* ---------- read aloud ---------- */

function fakeVoices(languages) {
    window.__spoken = [];
    window.SpeechSynthesisUtterance = function (text) { this.text = text; };
    Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
            getVoices: () => languages.map(lang => ({ name: lang, lang, localService: true })),
            speak: utterance => { if (utterance.text) window.__spoken.push([utterance.lang, utterance.text]); },
            cancel() {}, addEventListener() {}, removeEventListener() {}
        }
    });
}

test('reads the answer aloud only when switched on, and never with a voice of another language', async ({ page }) => {
    await page.addInitScript(fakeVoices, ['en-GB']);
    await open(page, { settings: { station: { autoCapture: false } } });
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    expect(await page.evaluate(() => window.__spoken)).toEqual([]);

    await page.goto('/next/?mode=station&setup=1');
    await setupDialog(page).locator('input[name="speak"]').check();
    await setupDialog(page).getByRole('button', { name: 'Save' }).click();
    await ready(page);
    await page.getByRole('button', { name: 'Check item' }).click();
    await onScreen(page, 'answer');
    await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(1);
    const [[lang, text]] = await page.evaluate(() => window.__spoken);
    expect(lang).toBe('en-GB');
    expect(text).toContain('Yellow bin');

    await page.getByRole('button', { name: 'Deutsch' }).click(); // no German voice here
    await expect(page.locator('.bin-title')).toHaveText('Gelbe Tonne / Gelber Sack');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__spoken.length)).toBe(1);
});

/* ---------- common things without camera and AI ---------- */

test('offline, a tap on a common thing answers at once, without a request or a count', async ({ page, context }) => {
    const { calls, errors } = await open(page);
    await ready(page);
    await context.setOffline(true);
    await onScreen(page, 'offline');
    await expect(page.locator('.choices button')).toHaveCount(12);
    await shot(page, 'offline-choices');
    const ms = await page.evaluate(() => new Promise(resolve => {
        const start = performance.now();
        new MutationObserver((changes, observer) => {
            if (!document.querySelector('.panel.answer')) return;
            observer.disconnect();
            resolve(performance.now() - start);
        }).observe(document.body, { childList: true, subtree: true });
        document.querySelector('.choices [data-item="battery"]').click();
    }));
    expect(ms).toBeLessThan(200);
    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Battery collection box');
    await page.getByRole('button', { name: 'Deutsch' }).click();
    await expect(page.locator('.item-name')).toHaveText(/Batterie/i);
    expect(calls).toHaveLength(0);
    expect(await used(page)).toBe(0);
    expect(errors).toEqual([]);
});

test('the common things are there when idle, at the limit and without a camera', async ({ page }) => {
    const { calls } = await open(page, { used: 50 });
    await onScreen(page, 'limit');
    await page.locator('.choices [data-item="newspaper"]').click();
    await onScreen(page, 'answer');
    await expect(page.locator('.bin-title')).toHaveText('Paper bin (blue)');
    await expect(page.locator('.bin.is-target')).toHaveAttribute('data-bin', 'de-paper');
    await onScreen(page, 'limit', 16000);
    expect(calls).toHaveLength(0);

    await page.evaluate(() => localStorage.removeItem('easybin-daily-scans'));
    await onScreen(page, 'idle');
    await page.getByRole('button', { name: 'Choose by hand' }).click();
    await onScreen(page, 'quick');
    await show(page, 'bottle'); // a hand in front of the screen takes no picture
    await page.waitForTimeout(3000);
    await onScreen(page, 'quick');
    await page.getByRole('button', { name: 'Back' }).click();
    await onScreen(page, 'idle');

    await page.evaluate(() => window.__unplug());
    await onScreen(page, 'noCamera');
    await page.locator('.choices [data-item="pet-bottle"]').click();
    await onScreen(page, 'answer');
    expect(calls).toHaveLength(0);
});

/* ---------- language buttons and the setup link ---------- */

test('language buttons: the country’s own and English, or those chosen in setup', async ({ page }) => {
    await open(page);
    await ready(page);
    const buttons = page.locator('.languages button');
    await expect(buttons).toHaveText(['English', 'Deutsch']);
    await page.goto('/next/?mode=station&setup=1');
    await setupDialog(page).locator('input[name="languages"][value="it"]').check();
    await setupDialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(buttons).toHaveText(['English', 'Deutsch', 'Italiano']);
});

test('a setup link carries the bins to another screen, without PIN or camera', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, {
        settings: { region: 'br', station: { cameraId: 'top', languages: ['pt', 'en'], bins: { br: [{ id: 'br-glass', enabled: true, name: 'Vidro aqui', color: '#003366' }] } } }
    });
    await ready(page);
    await page.keyboard.press('F2');
    await setupDialog(page).getByRole('button', { name: 'Copy setup as link' }).click();
    await expect(setupDialog(page)).toContainText('Link copied');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const data = JSON.parse(Buffer.from(link.split('#setup=')[1], 'base64url').toString());
    expect(Object.keys(data).sort()).toEqual(['autoCapture', 'bins', 'language', 'languages', 'region', 'sensitivity', 'speak']);
    expect(JSON.stringify(data)).not.toContain('top'); // the camera stays with its screen

    const other = await context.newPage();
    await open(other, { settings: { region: 'de' } });
    await other.evaluate(() => localStorage.setItem('easybin-next-settings', JSON.stringify({ language: 'en', region: 'de' })));
    await other.goto(link);
    await expect(other.getByRole('dialog')).toContainText('come from a link');
    expect(await other.evaluate(() => window.EasyBin.store.settings().region)).toBe('de'); // nothing yet
    await other.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(other.locator('.bin')).toHaveText(['Vidro aqui']);
    await expect(other.locator('.languages button')).toHaveText(['English', 'Português']);
    expect(await address(other)).toBe('?mode=station');
});

test('a bad setup link changes nothing', async ({ page }) => {
    const evil = Buffer.from(JSON.stringify({ region: 'zz', bins: [] })).toString('base64url');
    const { errors } = await open(page, { query: `&setup=1#setup=${evil}` });
    await expect(setupDialog(page)).toContainText('could not be read');
    await setupDialog(page).getByRole('button', { name: 'Cancel' }).click();
    await onScreen(page, 'idle');
    expect(errors).toEqual([]);
});

/* ---------- every public screen fits common monitors ---------- */

for (const [width, height] of [[1024, 768], [1280, 720], [1920, 1080], [1080, 1920]]) for (const shown of [ALL.languages, ['sv', 'nb', 'da'], ['pl', 'tr', 'uk']]) {
    test(`all screens fit ${width}x${height} in ${shown.join(', ')}`, async ({ page, context }) => {
        test.setTimeout(120000);
        await page.setViewportSize({ width, height });
        const { errors } = await open(page, {
            settings: { region: 'at', language: shown[0], station: { languages: shown, autoCapture: false } },
            answer: [item('Newspaper', 'paper'), item('Bleach bottle', 'plastic', { kind: 'cleaner' }), item('AA battery', 'battery'), item('Paint can', 'hazardous')]
        });
        const languages = async name => {
            for (const code of shown) {
                await page.locator(`.languages [data-lang="${code}"]`).click();
                await page.waitForTimeout(100);
                await shot(page, `${name}-${code}`);
                await noOverflow(page);
            }
        };
        await onScreen(page, 'idle');
        await languages('idle');
        await page.locator('.second-button').click();
        await onScreen(page, 'quick');
        await languages('quick');
        await page.locator('.choices [data-item="battery"]').click();
        await onScreen(page, 'answer');
        await languages('answer-one');
        await onScreen(page, 'idle', 16000);
        await page.locator('.check-button').click();
        await onScreen(page, 'answer');
        await languages('answer-many');
        await context.setOffline(true);
        await onScreen(page, 'offline', 16000);
        await languages('offline');
        await context.setOffline(false);
        await page.evaluate(() => window.__unplug());
        await onScreen(page, 'noCamera');
        await languages('noCamera');
        await page.evaluate(() => {
            window.__cameraMissing = false;
            const now = new Date();
            localStorage.setItem('easybin-daily-scans', JSON.stringify({ day: `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`, used: 50 }));
        });
        await onScreen(page, 'limit');
        await languages('limit');
        expect(errors).toEqual([]);
    });
}

test('the common things to tap are named, and warned about, in a language whose names are in search/names', async ({ page }) => {
    const { errors } = await open(page, { settings: { language: 'es', region: 'es' } });
    await page.getByRole('button', { name: 'Elegir a mano' }).click();
    await expect(page.locator('.choices [data-item="battery"]')).toContainText('pila');
    await page.locator('.choices [data-item="battery"]').click();
    await expect(station(page)).toContainText('pila');
    await expect(station(page)).toContainText('Nunca lo deposites en un contenedor doméstico');
    expect(errors).toEqual([]);
});
