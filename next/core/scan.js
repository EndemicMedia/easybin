/**
 * Sends a photo to Relay and returns the items with their bins.
 * Needs packs.js, prompt.js and parse.js loaded first, and the country's pack read (packs.load).
 * No API key is sent: Relay identifies the app by its Origin header.
 */
(function () {
    const node = typeof module !== 'undefined' && module.exports;
    const core = () => (node
        ? { ...require('./packs.js'), ...require('./prompt.js'), ...require('./parse.js') }
        : window.EasyBin);

    const DEFAULTS = {
        endpoint: 'https://llm.endemicmedia.com/v1/messages',
        model: 'deepseek-v4.1-flash',
        maxTokens: 1500,
        timeoutMs: 30000,
        retryDelayMs: 1500
    };

    class ScanError extends Error {
        /** @param {'limit'|'busy'|'offline'|'failed'} code */
        constructor(code, message, resetAt = null) {
            super(message);
            this.name = 'ScanError';
            this.code = code;
            this.resetAt = resetAt;
        }
    }

    function buildRequest(dataUrl, { language = 'en', model = DEFAULTS.model, maxTokens = DEFAULTS.maxTokens } = {}) {
        const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl || '');
        if (!match) throw new ScanError('failed', 'No image captured');
        return {
            model,
            max_tokens: maxTokens,
            thinking: { type: 'disabled' },
            metadata: { language },
            // Apart from the photo: Relay caches it, and text in the photo cannot pass for it.
            system: core().buildPrompt(language),
            messages: [{
                role: 'user',
                content: [
                    { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } },
                    { type: 'text', text: 'What is being thrown away?' }
                ]
            }]
        };
    }

    async function errorFrom(response) {
        let code = '';
        let message = `HTTP ${response.status}`;
        try {
            const body = await response.json();
            code = body?.error?.code || '';
            message = body?.error?.message || message;
        } catch (_) { /* gateway errors are HTML */ }
        if (response.status === 429) {
            return code === 'daily_cap_exceeded'
                ? new ScanError('limit', message, response.headers?.get?.('X-RateLimit-Reset') || null)
                : new ScanError('busy', message);
        }
        return new ScanError([502, 503, 504].indexOf(response.status) !== -1 ? 'busy' : 'failed', message);
    }

    function transportError(error) {
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        return new ScanError(offline ? 'offline' : 'busy', error.message);
    }

    async function request(body, { endpoint, timeoutMs, retryDelayMs, fetchImpl, licenseKey }) {
        const headers = { 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01' };
        if (licenseKey) headers['X-License-Key'] = licenseKey; // only ever set together with our proxy
        // One retry, only for gateway/overload errors: every attempt costs quota.
        for (let attempt = 1; ; attempt++) {
            let response;
            try {
                response = await fetchImpl(endpoint, {
                    method: 'POST',
                    headers,
                    body,
                    signal: AbortSignal.timeout(timeoutMs)
                });
            } catch (error) {
                throw transportError(error);
            }
            if (response.ok) {
                try {
                    return await response.json();
                } catch (error) {
                    throw new ScanError('failed', 'Unreadable answer');
                }
            }
            const failure = await errorFrom(response);
            if (attempt > 1 || (response.status !== 502 && response.status !== 503)) throw failure;
            await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
    }

    async function scan(dataUrl, options = {}) {
        const settings = { ...DEFAULTS };
        for (const [key, value] of Object.entries(options)) if (value !== undefined) settings[key] = value;
        settings.fetchImpl = settings.fetchImpl || ((url, init) => fetch(url, init));

        const data = await request(JSON.stringify(buildRequest(dataUrl, settings)), settings);
        if (data?.stop_reason === 'max_tokens') throw new ScanError('failed', 'The answer was cut off');
        const text = Array.isArray(data?.content)
            ? data.content.filter(block => block.type === 'text').map(block => block.text).join('')
            : '';

        const { parseScan, binFor } = core();
        let items;
        try {
            items = parseScan(text).items;
        } catch (error) {
            throw new ScanError('failed', error.message);
        }
        // The layouts can always rely on at least one item.
        if (!items.length) items = [{ name: '', category: 'unknown', kind: '', confidence: 0, contaminated: false, deposit: false, why: '' }];
        return { items: items.map(item => ({ ...item, bin: binFor(item, settings.region) })) };
    }

    const api = { scan, ScanError, buildRequest };
    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, api);
    if (node) module.exports = api;
})();
