/** @jest-environment node */
const { scan, ScanError, buildRequest } = require('../../next/core/scan.js');
const { buildPrompt } = require('../../next/core/prompt.js');
const packs = require('../../next/core/packs.js');
beforeAll(() => Promise.all(['de', 'it', 'us'].map(id => packs.load(id))));

const IMAGE = 'data:image/jpeg;base64,AAAA';
const item = { name: 'Flasche', category: 'glass', confidence: 0.9, contaminated: false, deposit: true, why: '' };
const reply = (text, extra = {}) => new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', ...extra }), { status: 200 });
const good = () => reply(JSON.stringify({ items: [item] }));
const failure = (status, code, headers) => new Response(JSON.stringify({ error: { code, message: 'no' } }), { status, headers });
const run = (fetchImpl, options) => scan(IMAGE, { region: 'de', language: 'de', retryDelayMs: 0, fetchImpl, ...options });
const codeOf = promise => promise.then(() => null, error => {
    expect(error).toBeInstanceOf(ScanError);
    return error.code;
});

afterEach(() => { delete global.navigator?.onLine; });

test('sends the Relay request shape without any auth header', async () => {
    const fetchImpl = jest.fn(async () => good());
    await run(fetchImpl, { endpoint: undefined, model: undefined });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://llm.endemicmedia.com/v1/messages');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01' });
    expect(JSON.parse(init.body)).toEqual({
        model: 'deepseek-v4.1-flash',
        max_tokens: 1500,
        thinking: { type: 'disabled' },
        metadata: { language: 'de' },
        system: buildPrompt('de'),
        messages: [{
            role: 'user',
            content: [
                { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
                { type: 'text', text: 'What is being thrown away?' }
            ]
        }]
    });
});

test('endpoint and model can be changed', async () => {
    const fetchImpl = jest.fn(async () => good());
    await run(fetchImpl, { endpoint: 'https://proxy.example/v1', model: 'other' });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://proxy.example/v1');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).model).toBe('other');
    expect(buildRequest(IMAGE).metadata).toEqual({ language: 'en' });
});

test('adds the regional bin to every item', async () => {
    const { items } = await run(async () => good());
    expect(items[0]).toMatchObject({ ...item, bin: { id: 'de-deposit' } });
});

test('a spray can called metal comes back as hazardous waste, to be asked about', async () => {
    const can = { name: 'Deodorant spray', category: 'metal', confidence: 0.9, contaminated: false, deposit: false, why: '' };
    for (const kind of [undefined, 'aerosol']) {
        const { items } = await run(async () => reply(JSON.stringify({ items: [{ ...can, kind }] })));
        expect(items[0]).toMatchObject({ category: 'metal', kind: 'aerosol', bin: { id: 'de-hazardous' } });
        expect(packs.dirtCheck(items[0], 'de').question.en).toBe('Is it completely empty?');
    }
});

test('one item without a name does not spoil the answer', async () => {
    const { items } = await run(async () => reply(JSON.stringify({ items: [item, { category: 'plastic' }] })));
    expect(items).toHaveLength(1);
    expect(await codeOf(run(async () => reply('{"items":[{"category":"plastic"}]}')))).toBe('failed');
});

test('always returns at least one item', async () => {
    const { items } = await run(async () => reply('{"items":[]}'));
    expect(items).toHaveLength(1);
    expect(items[0].bin.id).toBe('de-unknown');
});

test('uses the global fetch when none is given', async () => {
    const original = global.fetch;
    global.fetch = jest.fn(async () => good());
    try {
        await scan(IMAGE, { region: 'it' });
        expect(global.fetch).toHaveBeenCalledTimes(1);
    } finally {
        global.fetch = original;
    }
});

test.each([502, 503])('retries once after %i', async status => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(failure(status)).mockResolvedValueOnce(good());
    await expect(run(fetchImpl)).resolves.toBeDefined();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test('gives up as busy after the one retry', async () => {
    const fetchImpl = jest.fn(async () => failure(503));
    expect(await codeOf(run(fetchImpl))).toBe('busy');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test.each([
    [429, 'daily_cap_exceeded', 'limit'], [429, 'rate_limited', 'busy'], [504, '', 'busy'], [400, '', 'failed'], [403, '', 'failed'], [500, '', 'failed']
])('HTTP %i %s is %s, without a retry', async (status, code, expected) => {
    const fetchImpl = jest.fn(async () => failure(status, code));
    expect(await codeOf(run(fetchImpl))).toBe(expected);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test('keeps the reset time of the daily limit', async () => {
    const error = await run(async () => failure(429, 'daily_cap_exceeded', { 'X-RateLimit-Reset': '123' })).catch(e => e);
    expect(error.resetAt).toBe('123');
});

test('an HTML gateway page is still classified', async () => {
    expect(await codeOf(run(async () => new Response('<html>', { status: 504 })))).toBe('busy');
});

test('tells offline from busy when the request cannot be sent', async () => {
    const fetchImpl = async () => { throw new TypeError('network'); };
    expect(await codeOf(run(fetchImpl))).toBe('busy');
    const original = global.navigator;
    Object.defineProperty(global, 'navigator', { value: { onLine: false }, configurable: true });
    expect(await codeOf(run(fetchImpl))).toBe('offline');
    Object.defineProperty(global, 'navigator', { value: original, configurable: true });
});

test.each([
    ['a cut off answer', () => reply('{}', { stop_reason: 'max_tokens' })],
    ['an empty answer', () => reply('')],
    ['no content', () => new Response('{}', { status: 200 })],
    ['prose', () => reply('a bottle')],
    ['a non-JSON body', () => new Response('<html>', { status: 200 })]
])('%s is failed', async (_, response) => {
    expect(await codeOf(run(async () => response()))).toBe('failed');
});

test('rejects a missing image before calling the server', async () => {
    const fetchImpl = jest.fn();
    expect(await codeOf(scan('', { fetchImpl }))).toBe('failed');
    expect(fetchImpl).not.toHaveBeenCalled();
});

test('a subscription key is sent only when one is given', async () => {
    const fetchImpl = jest.fn(async () => good());
    await run(fetchImpl, { licenseKey: 'K1' });
    await run(fetchImpl, { licenseKey: undefined });
    expect(fetchImpl.mock.calls[0][1].headers['X-License-Key']).toBe('K1');
    expect(fetchImpl.mock.calls[1][1].headers).not.toHaveProperty('X-License-Key');
});
