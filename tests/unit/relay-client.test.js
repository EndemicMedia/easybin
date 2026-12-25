const { RelayVisionClient, buildScanRequest } = require('../../src/js/relay-client');

const IMAGE = 'data:image/jpeg;base64,AAAA';
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const fail = (status, code, reset) => ({
    ok: false,
    status,
    headers: { get: () => reset || null },
    json: async () => (code ? { error: { code, message: code } } : Promise.reject(new Error('html')))
});
const answer = ok({ content: [{ type: 'text', text: '{"items":[]}' }], stop_reason: 'end_turn' });
const client = () => new RelayVisionClient({ endpoint: 'https://relay.test/v1/messages', model: 'm', retryDelayMs: 0 });

beforeEach(() => { global.fetch = jest.fn(); });

test('sends one image and the prompt, and no credential', async () => {
    fetch.mockResolvedValue(answer);
    await expect(client().analyze('PROMPT', IMAGE, 'de')).resolves.toEqual({ content: '{"items":[]}' });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://relay.test/v1/messages');
    expect(Object.keys(init.headers)).toEqual(['Content-Type', 'anthropic-version']);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: 'm', max_tokens: 3000, thinking: { type: 'disabled' }, metadata: { language: 'de' } });
    expect(body.messages[0].content[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'AAAA' });
    expect(body.messages[0].content[1].text).toMatch(/^PROMPT\n\n.*German/);
});

test('unknown languages fall back to English and bad images are refused', () => {
    expect(buildScanRequest('p', IMAGE, { model: 'm', maxTokens: 1, language: 'toString' }).metadata.language).toBe('en');
    expect(() => buildScanRequest('p', 'data:,', { model: 'm', maxTokens: 1 })).toThrow('No image captured');
});

test.each([
    [fail(429, 'daily_cap_exceeded', '2027-01-01T00:00:00Z'), 'limit', 1],
    [fail(429, 'rate_limited'), 'busy', 1],
    [fail(503, 'no_eligible_driver'), 'busy', 2],
    [fail(502), 'busy', 2],
    [fail(504), 'busy', 1],
    [fail(400, 'invalid_request'), 'failed', 1]
])('maps errors and retries only gateway failures (%#)', async (response, code, calls) => {
    fetch.mockResolvedValue(response);
    await expect(client().analyze('p', IMAGE)).rejects.toMatchObject({ code });
    expect(fetch).toHaveBeenCalledTimes(calls);
});

test('keeps the reset time of a daily limit', async () => {
    fetch.mockResolvedValue(fail(429, 'daily_cap_exceeded', '2027-01-01T00:00:00Z'));
    await expect(client().analyze('p', IMAGE)).rejects.toMatchObject({ resetAt: '2027-01-01T00:00:00Z' });
});

test('recovers on the single retry', async () => {
    fetch.mockResolvedValueOnce(fail(502)).mockResolvedValueOnce(answer);
    await expect(client().analyze('p', IMAGE)).resolves.toHaveProperty('content');
});

test('network failures are reported without retrying', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(client().analyze('p', IMAGE)).rejects.toMatchObject({ code: 'busy' });
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(client().analyze('p', IMAGE)).rejects.toMatchObject({ code: 'offline' });
    expect(fetch).toHaveBeenCalledTimes(2);
});

test.each([
    [{ content: [{ type: 'text', text: '{' }], stop_reason: 'max_tokens' }],
    [{ content: [{ type: 'thinking' }], stop_reason: 'end_turn' }],
    [{}]
])('rejects unusable answers (%#)', async (body) => {
    fetch.mockResolvedValue(ok(body));
    await expect(client().analyze('p', IMAGE)).rejects.toMatchObject({ code: 'failed' });
});

test('sends a subscription key only when there is one', async () => {
    fetch.mockResolvedValue(answer);
    await new RelayVisionClient({ endpoint: 'https://proxy.test/scan', model: 'm', licenseKey: () => 'K' }).analyze('p', IMAGE);
    expect(fetch.mock.calls[0][1].headers['X-License-Key']).toBe('K');
});
