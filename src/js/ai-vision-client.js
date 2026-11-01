/**
 * Multi-Provider Vision AI Client
 * Manages rotation across multiple vision API providers
 */

// Adapters are loaded from ai-provider-adapters.js and available on window
// No need to import/declare them here

class MultiProviderVisionClient {
    constructor(apiKeyManager = null) {
        this.apiKeyManager = apiKeyManager;

        // Base delay (ms) for exponential backoff between retries.
        // Overridable (e.g. set to 0 in tests) to keep production behavior intact.
        this.retryDelayBase = 1000;
        this.maxRetryDelay = 5000;
        this.catalogTTL = 30 * 60 * 1000;
        this.pollinationsCatalog = null;
        this.unavailableModels = new Set();

        // Provider configurations in priority order
        this.providers = this.configureProviders();

        // Provider health stats
        this.providerStats = {};
        this.providers.forEach(p => {
            this.providerStats[p.name] = {
                success: 0,
                failed: 0,
                lastFailure: null
            };
        });
    }

    /**
     * Configure providers based on available API keys
     * @returns {Array} Configured providers
     */
    configureProviders() {
        const providers = [
            // Pollinations requires a valid API key for current vision requests.
            {
                name: 'pollinations-openai',
                endpoint: 'https://gen.pollinations.ai/v1/chat/completions',
                model: 'openai',
                adapter: new window.PollinationsAdapter('openai'),
                maxRetries: 2,
                timeout: 30000,
                requiresAuth: true,
                authType: 'bearer' // Use Bearer token when key is available
            },
            {
                name: 'pollinations-gemini',
                endpoint: 'https://gen.pollinations.ai/v1/chat/completions',
                model: 'gemini',
                adapter: new window.PollinationsAdapter('gemini'),
                maxRetries: 2,
                timeout: 30000,
                requiresAuth: true,
                authType: 'bearer'
            }
        ];

        // Add Google Gemini models if API key is available (in speed order)
        if (this.apiKeyManager && this.apiKeyManager.hasKey('google')) {
            const geminiModels = [
                { id: 'gemini-flash-lite-latest', name: 'flash-lite', timeout: 10000, speed: '1.6s' },
                { id: 'gemini-2.5-flash-lite', name: '2.5-flash-lite', timeout: 12000, speed: '2.3s' },
                { id: 'gemini-flash-latest', name: 'flash', timeout: 15000, speed: '3.2s' },
                { id: 'gemini-2.5-flash', name: '2.5-flash', timeout: 20000, speed: '4.8s' }
            ];

            geminiModels.forEach(model => {
                providers.push({
                    name: `google-gemini-${model.name}`,
                    endpoint: `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent`,
                    model: `models/${model.id}`,
                    adapter: new window.GeminiAdapter(`models/${model.id}`),
                    maxRetries: 2,
                    timeout: model.timeout,
                    requiresAuth: true,
                    authType: 'google-header'
                });
            });

            console.log(`[MultiProvider] Added ${geminiModels.length} Google Gemini models (fastest to slowest)`);
        }

        // Add OpenRouter providers if API key is available
        if (this.apiKeyManager && this.apiKeyManager.hasKey('openrouter')) {
            // The free router selects an available model supporting image input.
            providers.push({
                name: 'openrouter-free',
                endpoint: 'https://openrouter.ai/api/v1/chat/completions',
                model: 'openrouter/free',
                adapter: new window.OpenRouterAdapter('openrouter/free'),
                maxRetries: 2,
                timeout: 35000,
                requiresAuth: true,
                authType: 'bearer'
            });

            console.log('[MultiProvider] Added OpenRouter free vision router');
        }

        return providers;
    }

    getProviders() {
        return this.providers;
    }

    getProviderStats() {
        return this.providerStats;
    }

    async loadPollinationsCatalog() {
        if (this.pollinationsCatalog && Date.now() - this.pollinationsCatalog.fetchedAt < this.catalogTTL) {
            return this.pollinationsCatalog.promise;
        }

        const promise = (async () => {
            const response = await fetch('https://gen.pollinations.ai/text/models', {
                headers: { Accept: 'application/json' },
                signal: AbortSignal.timeout(8000)
            });
            if (!response.ok) {
                throw new Error(`Pollinations catalog HTTP ${response.status}`);
            }
            const catalog = await response.json();
            if (!Array.isArray(catalog)) {
                throw new Error('Invalid Pollinations model catalog');
            }
            return catalog;
        })();
        this.pollinationsCatalog = { fetchedAt: Date.now(), promise };
        return promise;
    }

    async resolvePollinationsProviders(providers) {
        const catalog = await this.loadPollinationsCatalog();
        const eligible = catalog.filter(entry =>
            typeof entry?.name === 'string' && entry.name.length > 0 &&
            entry.paid_only === false &&
            Array.isArray(entry.input_modalities) && entry.input_modalities.includes('image') &&
            Array.isArray(entry.output_modalities) && entry.output_modalities.includes('text') &&
            !this.unavailableModels.has(entry.name) &&
            !/down|offline|unavailable|unhealthy/i.test(entry.health?.status || '')
        );
        const candidates = providers.map(provider => {
            const entry = eligible.find(model =>
                model.name === provider.model || (Array.isArray(model.aliases) && model.aliases.includes(provider.model))
            );
            return entry ? { provider, entry } : null;
        }).filter(Boolean);

        // If both preferred aliases disappeared, use eligible image models,
        // never text-only models from the full catalog.
        if (candidates.length === 0 && providers.length > 0) {
            eligible.slice(0, providers.length).forEach((entry, index) => {
                candidates.push({ provider: providers[index], entry });
            });
        }

        const seen = new Set();
        return candidates.filter(({ entry }) => {
            if (seen.has(entry.name) || this.unavailableModels.has(entry.name)) return false;
            seen.add(entry.name);
            return true;
        }).map(({ provider, entry }) => ({
            ...provider,
            model: entry.name,
            adapter: new window.PollinationsAdapter(entry.name)
        }));
    }

    /**
     * Analyze an image using multi-provider rotation
     * @param {string} prompt - The analysis prompt
     * @param {string} imageData - Base64 encoded image data
     * @returns {Promise<Object>} - Analysis result
     */
    async analyze(prompt, imageData) {
        const attemptedProviders = [];
        let lastError = null;
        let providers = this.providers;
        const pollinations = providers.filter(provider => provider.name.startsWith('pollinations-'));
        if (pollinations.length > 0) {
            let resolved = [];
            try {
                resolved = await this.resolvePollinationsProviders(pollinations);
                if (resolved.length === 0) {
                    throw new Error('No healthy, non-paid-only Pollinations vision models available');
                }
            } catch (error) {
                console.warn('[MultiProvider] Skipping Pollinations:', error.message);
                lastError = error;
            }
            providers = [...resolved, ...providers.filter(provider => !provider.name.startsWith('pollinations-'))];
        }

        // Try each provider in order
        for (const provider of providers) {
            console.log(`[MultiProvider] Trying ${provider.name}...`);

            // Try with retries
            for (let attempt = 0; attempt <= provider.maxRetries; attempt++) {
                try {
                    const startTime = Date.now();

                    // Format request using provider's adapter
                    const requestPayload = provider.adapter.formatRequest(prompt, imageData);

                    // Prepare headers and URL
                    const headers = {
                        'Content-Type': 'application/json'
                    };

                    let fetchUrl = provider.endpoint;

                    if (provider.requiresAuth) {
                        let apiKey = null;

                        // Get API key based on provider
                        if (provider.name.includes('google')) {
                            apiKey = this.apiKeyManager?.getKey('google');
                        } else if (provider.name.includes('openrouter')) {
                            apiKey = this.apiKeyManager?.getKey('openrouter');
                        } else if (provider.name.includes('pollinations')) {
                            apiKey = this.apiKeyManager?.getKey('pollinations');
                        }

                        // Add the provider-specific credential when configured.
                        if (apiKey) {
                            if (provider.authType === 'bearer') {
                                headers['Authorization'] = `Bearer ${apiKey}`;
                            } else if (provider.authType === 'google-header') {
                                // Google Generative Language API: pass the key via
                                // the x-goog-api-key header instead of a ?key= query
                                // param so it never appears in URLs or server logs.
                                headers['x-goog-api-key'] = apiKey;
                            } else if (provider.authType === 'query') {
                                // Legacy query-param auth fallback
                                fetchUrl += `?key=${encodeURIComponent(apiKey)}`;
                            }
                        }
                    }

                    // The provider decides whether an absent credential is accepted.
                    const response = await fetch(fetchUrl, {
                        method: 'POST',
                        headers: headers,
                        body: JSON.stringify(requestPayload),
                        signal: AbortSignal.timeout(provider.timeout)
                    });

                    const responseTime = Date.now() - startTime;

                    // Retryable provider failures are handled below; auth and quota
                    // failures should move on without retrying the same request.
                    if (response.status === 429 || (response.status >= 400 && response.status < 500)) {
                        const reason = `HTTP ${response.status}: ${response.statusText}`;
                        if (provider.name.startsWith('pollinations-')) {
                            let unavailable = response.status === 404 || response.status === 410;
                            if (response.status === 400 || response.status === 422) {
                                const detail = await response.text();
                                unavailable = /no longer available|invalid model|unknown model|model[^.]{0,60}(?:not found|does not exist|not supported|deprecated|retired|unavailable)|no endpoints found/i.test(detail);
                            }
                            if (unavailable) this.unavailableModels.add(provider.model);
                        }
                        console.warn(`[MultiProvider] ${provider.name} unavailable (${reason}), moving to next provider`);
                        this.providerStats[provider.name].failed++;
                        this.providerStats[provider.name].lastFailure = Date.now();
                        attemptedProviders.push(provider.name);
                        lastError = new Error(reason);
                        break;
                    }

                    // Handle other errors
                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                    }

                    // Parse response
                    const data = await response.json();
                    const parsed = provider.adapter.parseResponse(data);

                    // Success!
                    this.providerStats[provider.name].success++;
                    console.log(`[MultiProvider] ✅ ${provider.name} succeeded in ${responseTime}ms`);

                    return {
                        content: parsed.content,
                        provider: provider.name,
                        model: data.model || provider.model,
                        timestamp: new Date().toISOString(),
                        responseTime: responseTime,
                        attempt: attempt + 1
                    };

                } catch (error) {
                    lastError = error;
                    this.providerStats[provider.name].failed++;
                    this.providerStats[provider.name].lastFailure = Date.now();

                    console.warn(`[MultiProvider] ${provider.name} attempt ${attempt + 1}/${provider.maxRetries + 1} failed:`, error.message);

                    // If this was the last retry for this provider, move to next provider
                    if (attempt === provider.maxRetries) {
                        attemptedProviders.push(provider.name);
                        break;
                    }

                    // Wait before retry (exponential backoff)
                    const delay = Math.min(this.retryDelayBase * Math.pow(2, attempt), this.maxRetryDelay);
                    await new Promise(resolve => setTimeout(resolve, delay));
                }
            }
        }

        // All providers failed
        const error = new Error(
            `All vision providers failed after trying: ${attemptedProviders.join(', ')}. Last error: ${lastError?.message || 'Unknown'}`
        );
        error.attemptedProviders = attemptedProviders;
        error.originalError = lastError;
        throw error;
    }
}

// Export for Node.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MultiProviderVisionClient };
}
