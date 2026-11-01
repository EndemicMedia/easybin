describe('Security manager behavior', () => {
    let manager;
    let warn;
    let error;
    let originalPermissions;
    let originalSecureContext;
    let originalCreateObjectURL;
    let originalRevokeObjectURL;
    beforeEach(() => {
        originalPermissions = Object.getOwnPropertyDescriptor(navigator, 'permissions');
        originalSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
        originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
        originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
        Object.defineProperty(navigator, 'permissions', {
            configurable: true, value: { query: jest.fn().mockResolvedValue({ state: 'granted' }) }
        });
        warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        error = jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'log').mockImplementation(() => {});
        jest.resetModules();
        const { SecurityManager } = require('../../src/js/security');
        manager = Object.create(SecurityManager.prototype);
        manager.cspViolations = [];
        manager.permissionStates = new Map();
        window.trackEvent = jest.fn();
    });
    afterEach(() => {
        for (const [target, name, descriptor] of [
            [navigator, 'permissions', originalPermissions],
            [window, 'isSecureContext', originalSecureContext],
            [URL, 'createObjectURL', originalCreateObjectURL],
            [URL, 'revokeObjectURL', originalRevokeObjectURL]
        ]) {
            if (descriptor) Object.defineProperty(target, name, descriptor);
            else delete target[name];
        }
        jest.restoreAllMocks();
        jest.useRealTimers();
        delete window.trackEvent;
    });

    test('redacts paths, IP addresses, and long tokens in error messages', () => {
        expect(manager.sanitizeErrorMessage('failed /private/file at 192.168.1.2 abcdefghijklmnopqrstuvwxyz'))
            .toBe('failed [path] at [ip] [token]');
    });

    test('deferred script initialization preserves the live browser instance', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
        jest.resetModules();
        const { SecurityManager } = require('../../src/js/security');
        expect(window.SecurityManager).toBeInstanceOf(SecurityManager);
        expect(typeof window.SecurityManager.validateCameraAccess).toBe('function');
    });

    test('reports permission states and CSP count', () => {
        manager.permissionStates.set('camera', 'granted');
        manager.cspViolations.push({});
        expect(manager.getSecurityStatus()).toMatchObject({
            cspViolations: 1, permissions: { camera: 'granted' }, protocol: 'http:'
        });
    });

    test('records CSP violations and reports their directive', () => {
        manager.setupCSPReporting();
        const event = new Event('securitypolicyviolation');
        Object.assign(event, { violatedDirective: 'script-src', blockedURI: 'https://example.test/script.js' });
        document.dispatchEvent(event);
        expect(manager.cspViolations).toHaveLength(1);
        expect(window.trackEvent).toHaveBeenCalledWith('security', 'csp_violation', expect.objectContaining({ directive: 'script-src' }));
    });

    test('denied camera permission does not request a stream', async () => {
        Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: jest.fn().mockResolvedValue({ state: 'denied' }) } });
        navigator.mediaDevices.getUserMedia.mockClear();
        expect(await manager.validateCameraAccess()).toBe(false);
        expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalled();
    });

    test('successful camera validation releases every media track', async () => {
        const tracks = [{ stop: jest.fn() }, { stop: jest.fn() }];
        navigator.permissions.query.mockResolvedValue({ state: 'granted' });
        navigator.mediaDevices.getUserMedia.mockResolvedValue({ getTracks: () => tracks });
        expect(await manager.validateCameraAccess()).toBe(true);
        tracks.forEach(track => expect(track.stop).toHaveBeenCalledTimes(1));
    });

    test('camera device failure is explicitly reported', async () => {
        navigator.permissions.query.mockResolvedValue({ state: 'prompt' });
        navigator.mediaDevices.getUserMedia.mockRejectedValue(new Error('No camera'));
        expect(await manager.validateCameraAccess()).toBe(false);
        expect(window.trackEvent).toHaveBeenCalledWith('security', 'camera_validation_failed', { error: 'No camera' });
    });

    test('secure blobs are revoked after five minutes', () => {
        jest.useFakeTimers();
        URL.createObjectURL = jest.fn().mockReturnValue('blob:test');
        URL.revokeObjectURL = jest.fn();
        expect(manager.createSecureBlob('image')).toBe('blob:test');
        expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
        jest.advanceTimersByTime(5 * 60 * 1000);
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    });

    test('oversized blobs are rejected before creating an object URL', () => {
        URL.createObjectURL = jest.fn();
        expect(manager.createSecureBlob(new Uint8Array(10 * 1024 * 1024 + 1))).toBeNull();
        expect(URL.createObjectURL).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalled();
    });

    test.each([true, false])('validates secure context: %s', secure => {
        Object.defineProperty(window, 'isSecureContext', { configurable: true, value: secure });
        expect(manager.validateSecureContext()).toBe(secure);
        if (!secure) expect(window.trackEvent).toHaveBeenCalledWith('security', 'insecure_context', expect.any(Object));
    });
});
