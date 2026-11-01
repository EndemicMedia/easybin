/**
 * API Key Manager
 * Manages user API keys in browser localStorage
 */

class APIKeyManager {
    constructor() {
        this.storageKey = 'easybin_api_keys';
        this.keys = this.loadKeys();
    }

    /**
     * Load API keys from localStorage
     * @returns {Object} Stored API keys
     */
    loadKeys() {
        try {
            const stored = localStorage.getItem(this.storageKey);
            return stored ? JSON.parse(stored) : {};
        } catch (error) {
            console.error('Failed to load API keys:', error);
            return {};
        }
    }

    /**
     * Save API keys to localStorage
     * @param {Object} keys - Keys to save
     */
    saveKeys(keys) {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(keys));
            this.keys = keys;
            console.log('API keys saved successfully');
            return true;
        } catch (error) {
            console.error('Failed to save API keys:', error);
            throw error;
        }
    }

    /**
     * Get API key for a specific provider
     * @param {string} provider - Provider name (e.g., 'openrouter', 'google', 'huggingface')
     * @returns {string|null} API key or null if not found
     */
    getKey(provider) {
        return this.keys[provider] || null;
    }

    /**
     * Validate the format of an API key for a given provider. Helps users catch
     * typos / wrong-provider keys before they are stored and used.
     * @param {string} provider - Provider name ('openrouter', 'google', 'pollinations')
     * @param {string} key - The raw API key to validate
     * @returns {{valid: boolean, message: string}}
     */
    static validateKeyFormat(provider, key) {
        const trimmed = (key || '').trim();
        if (!trimmed) {
            return { valid: false, message: 'Key is empty.' };
        }

        switch (provider) {
            case 'openrouter':
                // OpenRouter keys look like: sk-or-v1-xxxxxxxx...
                if (!/^sk-or-[A-Za-z0-9-]{10,}$/.test(trimmed)) {
                    return { valid: false, message: 'OpenRouter keys start with "sk-or-". Please check the key.' };
                }
                return { valid: true, message: '' };

            case 'google':
                // Google AI Studio (Gemini) keys look like: AIza... (~39 chars)
                if (!/^AIza[A-Za-z0-9_-]{30,}$/.test(trimmed)) {
                    return { valid: false, message: 'Google Gemini keys start with "AIza". Please check the key.' };
                }
                return { valid: true, message: '' };

            case 'pollinations':
                // Pollinations keys are short and free-form; just require a sane length.
                if (trimmed.length < 6) {
                    return { valid: false, message: 'Pollinations key looks too short.' };
                }
                return { valid: true, message: '' };

            default:
                // Unknown provider: accept any non-empty value.
                return { valid: true, message: '' };
        }
    }

    /**
     * Instance helper mirroring the static validator.
     * @param {string} provider
     * @param {string} key
     * @returns {{valid: boolean, message: string}}
     */
    validateKeyFormat(provider, key) {
        return APIKeyManager.validateKeyFormat(provider, key);
    }

    /**
     * Set API key for a provider
     * @param {string} provider - Provider name
     * @param {string} key - API key
     */
    setKey(provider, key) {
        this.saveKeys({
            ...this.keys,
            [provider]: key.trim()
        });
    }

    /**
     * Replace all provider keys in one storage operation.
     * @param {Record<string, string>} keys
     */
    setKeys(keys) {
        const cleanedKeys = Object.fromEntries(
            Object.entries(keys)
                .map(([provider, key]) => [provider, key.trim()])
                .filter(([, key]) => key)
        );
        this.saveKeys(cleanedKeys);
    }

    /**
     * Remove API key for a provider
     * @param {string} provider - Provider name
     */
    removeKey(provider) {
        const keys = { ...this.keys };
        delete keys[provider];
        this.saveKeys(keys);
    }

    /**
     * Clear all API keys
     */
    clearAll() {
        try {
            localStorage.removeItem(this.storageKey);
            this.keys = {};
            console.log('All API keys cleared');
        } catch (error) {
            console.error('Failed to clear API keys:', error);
            throw error;
        }
    }

    /**
     * Check if a provider has an API key configured
     * @param {string} provider - Provider name
     * @returns {boolean}
     */
    hasKey(provider) {
        return !!this.getKey(provider);
    }

    /**
     * Get all configured providers
     * @returns {string[]} List of provider names with keys
     */
    getConfiguredProviders() {
        return Object.keys(this.keys).filter(key => this.keys[key]);
    }
}

// Export for browser usage
if (typeof window !== 'undefined') {
    window.APIKeyManager = APIKeyManager;
}

// Export for Node.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = APIKeyManager;
}
