/**
 * Unit Tests for APIKeyManager
 * Focuses on API key format validation and storage behavior.
 */

const APIKeyManager = require('../../src/js/api-key-manager');

describe('APIKeyManager', () => {
    describe('validateKeyFormat (static)', () => {
        test('rejects empty keys', () => {
            expect(APIKeyManager.validateKeyFormat('google', '').valid).toBe(false);
            expect(APIKeyManager.validateKeyFormat('openrouter', '   ').valid).toBe(false);
        });

        test('accepts a well-formed Google Gemini key', () => {
            const key = 'AIza' + 'B'.repeat(35);
            expect(APIKeyManager.validateKeyFormat('google', key).valid).toBe(true);
        });

        test('rejects a Google key with the wrong prefix', () => {
            const result = APIKeyManager.validateKeyFormat('google', 'sk-or-v1-abcdefghij');
            expect(result.valid).toBe(false);
            expect(result.message).toMatch(/AIza/);
        });

        test('accepts a well-formed OpenRouter key', () => {
            expect(APIKeyManager.validateKeyFormat('openrouter', 'sk-or-v1-abcdef123456').valid).toBe(true);
        });

        test('rejects an OpenRouter key with the wrong prefix', () => {
            const result = APIKeyManager.validateKeyFormat('openrouter', 'AIzaSomethingHere');
            expect(result.valid).toBe(false);
            expect(result.message).toMatch(/sk-or-/);
        });

        test('accepts a reasonable Pollinations key and rejects too-short ones', () => {
            expect(APIKeyManager.validateKeyFormat('pollinations', 'abcdef').valid).toBe(true);
            expect(APIKeyManager.validateKeyFormat('pollinations', 'abc').valid).toBe(false);
        });

        test('accepts any non-empty value for unknown providers', () => {
            expect(APIKeyManager.validateKeyFormat('mystery', 'anything-goes').valid).toBe(true);
        });

        test('trims surrounding whitespace before validating', () => {
            const key = '  AIza' + 'C'.repeat(35) + '  ';
            expect(APIKeyManager.validateKeyFormat('google', key).valid).toBe(true);
        });
    });

    describe('instance validateKeyFormat', () => {
        test('mirrors the static validator', () => {
            const mgr = new APIKeyManager();
            expect(mgr.validateKeyFormat('openrouter', 'sk-or-v1-abcdef123456').valid).toBe(true);
            expect(mgr.validateKeyFormat('openrouter', 'nope').valid).toBe(false);
        });
    });

    describe('storage behavior', () => {
        let manager;

        beforeEach(() => {
            const values = new Map();
            jest.replaceProperty(global, 'localStorage', {
                getItem: jest.fn(key => values.get(key) || null),
                setItem: jest.fn((key, value) => values.set(key, value)),
                removeItem: jest.fn(key => values.delete(key))
            });
            manager = new APIKeyManager();
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        test('saves provider keys together and trims whitespace', () => {
            manager.setKeys({
                google: ' AIza' + 'D'.repeat(35) + ' ',
                openrouter: '',
                pollinations: ' pollinations-key '
            });

            expect(manager.getConfiguredProviders()).toEqual(['google', 'pollinations']);
            expect(JSON.parse(localStorage.getItem('easybin_api_keys'))).toEqual({
                google: 'AIza' + 'D'.repeat(35),
                pollinations: 'pollinations-key'
            });
        });

        test('does not report success or mutate keys when storage fails', () => {
            manager.setKey('google', 'existing-key');
            const storageError = new Error('Storage unavailable');
            localStorage.setItem.mockImplementation(() => {
                throw storageError;
            });
            jest.spyOn(console, 'error').mockImplementation(() => {});

            expect(() => manager.setKeys({ google: 'replacement-key' })).toThrow(storageError);
            expect(manager.getKey('google')).toBe('existing-key');
        });

        test('does not clear in-memory keys when storage removal fails', () => {
            manager.setKey('google', 'existing-key');
            const storageError = new Error('Storage unavailable');
            localStorage.removeItem.mockImplementation(() => {
                throw storageError;
            });
            jest.spyOn(console, 'error').mockImplementation(() => {});

            expect(() => manager.clearAll()).toThrow(storageError);
            expect(manager.getKey('google')).toBe('existing-key');
        });
    });
});
