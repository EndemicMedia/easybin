/**
 * Unit Tests for Multi-Provider Vision API Client
 * Tests the rotation logic and provider management
 */

describe('MultiProviderVisionClient', () => {
    let client;

    beforeEach(() => {
        // Will be implemented after tests are defined
        const { MultiProviderVisionClient } = require('../../src/js/ai-vision-client');
        jest.spyOn(MultiProviderVisionClient.prototype, 'loadPollinationsCatalog').mockResolvedValue([
            { name: 'openai', paid_only: false, input_modalities: ['image'], output_modalities: ['text'] },
            { name: 'gemini', paid_only: false, input_modalities: ['image'], output_modalities: ['text'] }
        ]);
        client = new MultiProviderVisionClient();
        // Remove backoff delay so failure-path tests don't hit Jest's timeout
        client.retryDelayBase = 0;
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('Pollinations catalog selection', () => {
        test('resolves aliases and excludes paid-only, text-only, and unhealthy models', async () => {
            client.loadPollinationsCatalog.mockResolvedValue([
                { name: 'vision-nano', aliases: ['openai'], paid_only: false, input_modalities: ['text', 'image'], output_modalities: ['text'], health: { status: 'healthy' } },
                { name: 'paid-vision', aliases: ['gemini'], paid_only: true, input_modalities: ['image'], output_modalities: ['text'] },
                { name: 'text-only', paid_only: false, input_modalities: ['text'], output_modalities: ['text'] },
                { name: 'down-vision', paid_only: false, input_modalities: ['image'], output_modalities: ['text'], health: { status: 'unhealthy' } }
            ]);
            global.fetch = jest.fn().mockResolvedValue({
                ok: true,
                json: async () => ({ choices: [{ message: { content: '{"items":[]}' } }] })
            });

            const result = await client.analyze('Identify waste', 'YWJj');
            expect(JSON.parse(global.fetch.mock.calls[0][1].body).model).toBe('vision-nano');
            expect(result.model).toBe('vision-nano');
            expect(await client.resolvePollinationsProviders(client.providers)).toHaveLength(1);
        });

        test('discovers an eligible vision replacement when preferred aliases disappear', async () => {
            client.loadPollinationsCatalog.mockResolvedValue([
                { name: 'text-only', paid_only: false, input_modalities: ['text'], output_modalities: ['text'] },
                { name: 'new-vision', paid_only: false, input_modalities: ['image'], output_modalities: ['text'] }
            ]);
            const providers = await client.resolvePollinationsProviders(client.providers);
            expect(providers.map(provider => provider.model)).toEqual(['new-vision']);
        });

        test('fails explicitly without generation when catalog validation fails', async () => {
            client.loadPollinationsCatalog.mockRejectedValue(new Error('Catalog unavailable'));
            global.fetch = jest.fn();
            await expect(client.analyze('Identify waste', 'YWJj')).rejects.toThrow('Catalog unavailable');
            expect(global.fetch).not.toHaveBeenCalled();
        });

        test('remembers retired models across scans without marking authentication failures as retirement', async () => {
            client.providers = [client.providers[0]];
            global.fetch = jest.fn().mockResolvedValue({ status: 404, statusText: 'Not Found', ok: false });
            await expect(client.analyze('Identify waste', 'YWJj')).rejects.toThrow();
            await expect(client.analyze('Identify waste', 'YWJj')).rejects.toThrow();
            expect(global.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).model)).toEqual(['openai', 'gemini']);

            client.unavailableModels.clear();
            global.fetch.mockResolvedValue({ status: 401, statusText: 'Unauthorized', ok: false });
            await expect(client.analyze('Identify waste', 'YWJj')).rejects.toThrow();
            expect(client.unavailableModels.size).toBe(0);
        });

        test('caches catalog requests for 30 minutes and refreshes after expiry', async () => {
            client.loadPollinationsCatalog.mockRestore();
            global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [] });
            const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
            await Promise.all([client.loadPollinationsCatalog(), client.loadPollinationsCatalog()]);
            expect(global.fetch).toHaveBeenCalledTimes(1);
            clock.mockReturnValue(1000 + client.catalogTTL);
            await client.loadPollinationsCatalog();
            expect(global.fetch).toHaveBeenCalledTimes(2);
        });
    });

    describe('Provider Configuration', () => {
        test('should have multiple providers configured', () => {
            const providers = client.getProviders();
            expect(providers.length).toBeGreaterThan(1);
            expect(providers).toContainEqual(
                expect.objectContaining({ name: 'pollinations-gemini' })
            );
            expect(providers).toContainEqual(
                expect.objectContaining({ name: 'pollinations-openai' })
            );
        });

        test('should order providers by priority', () => {
            const providers = client.getProviders();
            expect(providers[0].name).toBe('pollinations-openai');
            expect(providers[1].name).toBe('pollinations-gemini');
        });

        test('should have required fields for each provider', () => {
            const providers = client.getProviders();
            providers.forEach(provider => {
                expect(provider).toHaveProperty('name');
                expect(provider).toHaveProperty('endpoint');
                expect(provider).toHaveProperty('maxRetries');
                expect(provider).toHaveProperty('timeout');
                expect(provider).toHaveProperty('adapter');
            });
        });

        test('uses a single free vision router when an OpenRouter key is configured', async () => {
            const { MultiProviderVisionClient } = require('../../src/js/ai-vision-client');
            const routerClient = new MultiProviderVisionClient({
                hasKey: provider => provider === 'openrouter',
                getKey: provider => provider === 'openrouter' ? 'test-openrouter-key' : null
            });
            const routers = routerClient.getProviders().filter(provider => provider.name.startsWith('openrouter-'));

            expect(routers).toHaveLength(1);
            expect(routers[0].model).toBe('openrouter/free');
            expect(routers[0].requiresAuth).toBe(true);

            routerClient.providers = routers;
            global.fetch = jest.fn().mockResolvedValue({
                ok: true,
                json: async () => ({ choices: [{ message: { content: '{"items":[]}' } }] })
            });

            const result = await routerClient.analyze('Identify waste', 'data:image/jpeg;base64,YWJj');
            const [url, options] = global.fetch.mock.calls[0];
            const payload = JSON.parse(options.body);

            expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
            expect(options.headers.Authorization).toContain('test-openrouter-key');
            expect(payload.model).toBe('openrouter/free');
            expect(payload.messages[0].content[1].image_url.url).toBe('data:image/jpeg;base64,YWJj');
            expect(result.provider).toBe('openrouter-free');
        });
    });

    describe('Gemini Authentication', () => {
        test('should send the Google key via x-goog-api-key header, not the URL', async () => {
            // Build a client that has a Google key configured
            const { MultiProviderVisionClient } = require('../../src/js/ai-vision-client');
            const fakeKeyManager = {
                hasKey: (p) => p === 'google',
                getKey: (p) => (p === 'google' ? 'AIzaTESTKEY1234567890' : null)
            };
            const geminiClient = new MultiProviderVisionClient(fakeKeyManager);
            geminiClient.retryDelayBase = 0;

            // Force only the first (Gemini) provider to be attempted by making it succeed
            const geminiProvider = geminiClient.getProviders().find(p => p.name.includes('google-gemini'));
            expect(geminiProvider).toBeDefined();
            expect(geminiProvider.authType).toBe('google-header');

            const mockFetch = jest.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({
                    candidates: [{ content: { parts: [{ text: '{"items":[]}' }] } }]
                })
            });
            global.fetch = mockFetch;

            // Put Gemini first so it's the provider that's exercised
            geminiClient.providers = [geminiProvider];

            await geminiClient.analyze('test prompt', 'base64image');

            const [calledUrl, calledOptions] = mockFetch.mock.calls[0];
            // Key must NOT be in the URL
            expect(calledUrl).not.toContain('AIzaTESTKEY1234567890');
            expect(calledUrl).not.toContain('?key=');
            // Key MUST be in the x-goog-api-key header
            expect(calledOptions.headers['x-goog-api-key']).toBe('AIzaTESTKEY1234567890');
        });
    });

    describe('Provider Rotation', () => {
        test('should try primary provider first', async () => {
            const mockFetch = jest.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ choices: [{ message: { content: 'test' } }] })
            });
            global.fetch = mockFetch;

            await client.analyze('test prompt', 'base64image');

            const firstCall = mockFetch.mock.calls[0];
            expect(firstCall[0]).toContain('gen.pollinations.ai');
        });

        test('should fallback to secondary provider on primary failure', async () => {
            const mockFetch = jest.fn()
                .mockRejectedValueOnce(new Error('Primary failed'))
                .mockResolvedValueOnce({
                    ok: true,
                    json: () => Promise.resolve({ choices: [{ message: { content: 'test' } }] })
                });
            global.fetch = mockFetch;

            const result = await client.analyze('test prompt', 'base64image');

            expect(mockFetch).toHaveBeenCalledTimes(2);
            expect(result.provider).not.toBe('pollinations-gemini');
        });

        test('should try all providers before final failure', async () => {
            const mockFetch = jest.fn().mockRejectedValue(new Error('All failed'));
            global.fetch = mockFetch;

            await expect(client.analyze('test prompt', 'base64image')).rejects.toThrow();

            // Should have tried all providers with their max retries
            const totalAttempts = client.getProviders().reduce(
                (sum, p) => sum + (p.maxRetries + 1), 0
            );
            expect(mockFetch.mock.calls.length).toBeGreaterThanOrEqual(totalAttempts);
        });

        test('should respect retry count per provider', async () => {
            const mockFetch = jest.fn().mockRejectedValue(new Error('Failed'));
            global.fetch = mockFetch;

            await expect(client.analyze('test prompt', 'base64image')).rejects.toThrow();

            // Each provider should retry maxRetries times
            const provider = client.getProviders()[0];
            const expectedAttempts = provider.maxRetries + 1;

            // At least first provider should have been tried maxRetries + 1 times
            const firstProviderAttempts = mockFetch.mock.calls.filter(
                call => call[1]?.body?.includes(provider.model || provider.name)
            ).length;
            expect(firstProviderAttempts).toBeGreaterThanOrEqual(expectedAttempts);
        });
    });

    describe('Rate Limit Handling', () => {
        test('should skip to next provider on 429 rate limit', async () => {
            const mockFetch = jest.fn()
                .mockResolvedValueOnce({ status: 429, ok: false })
                .mockResolvedValueOnce({
                    ok: true,
                    json: () => Promise.resolve({ choices: [{ message: { content: 'test' } }] })
                });
            global.fetch = mockFetch;

            const result = await client.analyze('test prompt', 'base64image');

            expect(mockFetch).toHaveBeenCalledTimes(2);
            expect(result.provider).not.toBe('pollinations-openai');
        });

        test('should wait before retrying on rate limit', async () => {
            jest.useFakeTimers();
            const mockFetch = jest.fn()
                .mockResolvedValueOnce({ status: 429, ok: false, headers: new Map() })
                .mockResolvedValueOnce({
                    ok: true,
                    json: () => Promise.resolve({ choices: [{ message: { content: 'test' } }] })
                });
            global.fetch = mockFetch;

            const promise = client.analyze('test prompt', 'base64image');

            // Fast-forward time
            jest.advanceTimersByTime(3000);

            await promise;
            jest.useRealTimers();
        });
    });

    describe('Non-retryable Client Errors', () => {
        test.each([400, 401, 402, 403, 404, 429])('should not retry HTTP %i responses', async status => {
            const provider = client.getProviders()[0];
            client.providers = [provider];
            global.fetch = jest.fn().mockResolvedValue({
                status,
                statusText: 'Unavailable',
                text: async () => 'Invalid request',
                ok: false
            });

            await expect(client.analyze('test prompt', 'base64image')).rejects.toMatchObject({
                attemptedProviders: [provider.name]
            });

            expect(global.fetch).toHaveBeenCalledTimes(1);
        });
    });

    describe('Health Tracking', () => {
        test('should track successful requests per provider', async () => {
            const mockFetch = jest.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ choices: [{ message: { content: 'test' } }] })
            });
            global.fetch = mockFetch;

            await client.analyze('test prompt', 'base64image');

            const stats = client.getProviderStats();
            expect(stats['pollinations-openai'].success).toBeGreaterThan(0);
        });

        test('should track failed requests per provider', async () => {
            const mockFetch = jest.fn().mockRejectedValue(new Error('Failed'));
            global.fetch = mockFetch;

            await expect(client.analyze('test prompt', 'base64image')).rejects.toThrow();

            const stats = client.getProviderStats();
            const totalFailures = Object.values(stats).reduce((sum, s) => sum + s.failed, 0);
            expect(totalFailures).toBeGreaterThan(0);
        });

        test('should record last failure timestamp', async () => {
            const mockFetch = jest.fn().mockRejectedValue(new Error('Failed'));
            global.fetch = mockFetch;
            const beforeTest = Date.now();

            await expect(client.analyze('test prompt', 'base64image')).rejects.toThrow();

            const stats = client.getProviderStats();
            const hasRecentFailure = Object.values(stats).some(
                s => s.lastFailure && s.lastFailure >= beforeTest
            );
            expect(hasRecentFailure).toBe(true);
        });
    });

    describe('Response Normalization', () => {
        test('should normalize successful response', async () => {
            const mockFetch = jest.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({
                    choices: [{ message: { content: '{"items":[{"itemName":"test"}]}' } }]
                })
            });
            global.fetch = mockFetch;

            const result = await client.analyze('test prompt', 'base64image');

            expect(result).toHaveProperty('content');
            expect(result).toHaveProperty('provider');
            expect(result).toHaveProperty('timestamp');
            expect(result).toHaveProperty('responseTime');
        });

        test('should include provider name in response', async () => {
            const mockFetch = jest.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({
                    choices: [{ message: { content: 'test' } }]
                })
            });
            global.fetch = mockFetch;

            const result = await client.analyze('test prompt', 'base64image');

            expect(result.provider).toBeDefined();
            expect(typeof result.provider).toBe('string');
        });
    });

    describe('Error Handling', () => {
        test('should throw descriptive error after all providers fail', async () => {
            const mockFetch = jest.fn().mockRejectedValue(new Error('Network error'));
            global.fetch = mockFetch;

            await expect(client.analyze('test prompt', 'base64image'))
                .rejects
                .toThrow(/all vision providers/i);
        });

        test('should include attempted providers in error', async () => {
            const mockFetch = jest.fn().mockRejectedValue(new Error('Failed'));
            global.fetch = mockFetch;

            try {
                await client.analyze('test prompt', 'base64image');
            } catch (error) {
                expect(error.message).toContain('provider');
                expect(error.attemptedProviders).toBeDefined();
            }
        });
    });
});
