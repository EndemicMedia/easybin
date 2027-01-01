const store = {};
const answer = status => ({ ok: true, json: async () => ({ status }) });

beforeAll(() => {
    window.AppConfig = { UPGRADE_URL: '', PORTAL_URL: '', SCAN_ENDPOINT: 'https://proxy.test/scan' };
    require('../../src/js/upgrade');
});

beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
    localStorage.getItem.mockImplementation(key => store[key] || null);
    localStorage.setItem.mockImplementation((key, value) => { store[key] = value; });
    localStorage.removeItem.mockImplementation(key => { delete store[key]; });
    global.fetch = jest.fn();
    window.AppConfig.UPGRADE_URL = 'https://buy.test/link';
    window.AppConfig.PORTAL_URL = 'https://buy.test/portal';
});

test('there is nothing to buy until a checkout link is configured', () => {
    expect(window.Upgrade.configured()).toBe(true);
    window.AppConfig.UPGRADE_URL = '';
    expect(window.Upgrade.configured()).toBe(false);
});

test('stores only a confirmed key', async () => {
    fetch.mockResolvedValueOnce(answer('invalid'));
    await expect(window.Upgrade.activate('K')).resolves.toBe('invalid');
    expect(window.Upgrade.licenseKey()).toBeNull();

    fetch.mockRejectedValueOnce(new Error('down'));
    await expect(window.Upgrade.activate('K')).resolves.toBe('unknown');
    fetch.mockResolvedValueOnce({ ok: false });
    await expect(window.Upgrade.activate('K')).resolves.toBe('unknown');
    expect(window.Upgrade.licenseKey()).toBeNull();

    fetch.mockResolvedValueOnce(answer('active'));
    await expect(window.Upgrade.activate('K')).resolves.toBe('active');
    expect(fetch.mock.calls[3][0]).toBe('https://proxy.test/license');
    expect(fetch.mock.calls[3][1].headers).toEqual({ 'X-License-Key': 'K' });
    expect(window.Upgrade.licenseKey()).toBe('K');

    window.Upgrade.remove();
    expect(window.Upgrade.licenseKey()).toBeNull();
});

test('a stored key counts only while a checkout link is configured', () => {
    store['easybin-license'] = 'K';
    expect(window.Upgrade.activeKey()).toBe('K');
    window.AppConfig.UPGRADE_URL = '';
    expect(window.Upgrade.activeKey()).toBeNull();
    window.Upgrade.remove();
    expect(window.Upgrade.licenseKey()).toBeNull();
});
