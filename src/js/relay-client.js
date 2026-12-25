/**
 * Vision client for Relay (https://llm.endemicmedia.com).
 * The browser sends no API key: Relay identifies the app by its Origin header.
 * The same request can be pointed at the quota proxy (see proxy/README.md).
 */
(function () {
    const LANGUAGE_NAMES = { en: 'English', de: 'German', it: 'Italian', pt: 'Brazilian Portuguese' };

    class ScanError extends Error {
        /** @param {'limit'|'busy'|'offline'|'failed'} code */
        constructor(code, message, resetAt = null) {
            super(message);
            this.name = 'ScanError';
            this.code = code;
            this.resetAt = resetAt;
        }
    }

    function buildScanRequest(prompt, imageDataUrl, { model, maxTokens, language = 'en' }) {
        const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(imageDataUrl || '');
        if (!match) throw new ScanError('failed', 'No image captured');
        const lang = Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, language) ? language : 'en';
        return {
            model,
            max_tokens: maxTokens,
            thinking: { type: 'disabled' },
            metadata: { language: lang },
            messages: [{
                role: 'user',
                content: [
                    { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } },
                    { type: 'text', text: `${prompt}\n\nWrite the values of "itemName" and "reasoning" in ${LANGUAGE_NAMES[lang]}. Keep "primaryBin", "secondaryBin", "material" and "position" in English.` }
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
        if (response.status === 502 || response.status === 503 || response.status === 504) {
            return new ScanError('busy', message);
        }
        return new ScanError('failed', message);
    }

    class RelayVisionClient {
        constructor(options) {
            this.options = { maxTokens: 3000, timeoutMs: 45000, retryDelayMs: 1500, ...options };
        }

        async analyze(prompt, imageDataUrl, language) {
            const { endpoint, timeoutMs, retryDelayMs } = this.options;
            const body = JSON.stringify(buildScanRequest(prompt, imageDataUrl, { ...this.options, language }));
            const licenseKey = this.options.licenseKey?.();
            const headers = { 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01' };
            if (licenseKey) headers['X-License-Key'] = licenseKey;

            // One retry, only for gateway/overload errors: every attempt costs quota.
            for (let attempt = 1; ; attempt++) {
                let response;
                try {
                    response = await fetch(endpoint, {
                        method: 'POST',
                        headers,
                        body,
                        signal: AbortSignal.timeout(timeoutMs)
                    });
                } catch (error) {
                    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
                    throw new ScanError(offline ? 'offline' : 'busy', error.message);
                }

                if (!response.ok) {
                    const failure = await errorFrom(response);
                    if (attempt === 1 && (response.status === 502 || response.status === 503)) {
                        await new Promise(resolve => setTimeout(resolve, retryDelayMs));
                        continue;
                    }
                    throw failure;
                }

                const data = await response.json();
                if (data?.stop_reason === 'max_tokens') throw new ScanError('failed', 'The answer was cut off');
                const content = Array.isArray(data?.content)
                    ? data.content.filter(block => block.type === 'text').map(block => block.text).join('')
                    : '';
                if (!content.trim()) throw new ScanError('failed', 'Empty answer');
                return { content };
            }
        }
    }

    const api = { RelayVisionClient, ScanError, buildScanRequest };
    if (typeof window !== 'undefined') Object.assign(window, api);
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
