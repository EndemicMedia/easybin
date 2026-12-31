global.translations = require('fs') && new Function(
    require('fs').readFileSync(require('path').join(__dirname, '../../src/js/translations.js'), 'utf8') + '; return translations;')();

const store = {};
const el = id => document.getElementById(id);
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const answer = status => ({ ok: true, json: async () => ({ status }) });

beforeAll(() => {
    window.AppConfig = { UPGRADE_URL: '', PORTAL_URL: '', SCAN_ENDPOINT: 'https://proxy.test/scan' };
    require('../../src/js/dialogs');
    require('../../src/js/upgrade');
});

beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
    localStorage.getItem.mockImplementation(key => store[key] || null);
    localStorage.setItem.mockImplementation((key, value) => { store[key] = value; });
    localStorage.removeItem.mockImplementation(key => { delete store[key]; });
    global.fetch = jest.fn();
    document.body.innerHTML = '<button id="upgrade-button" class="hidden"></button>';
    window.AppConfig.UPGRADE_URL = 'https://buy.test/link';
    window.AppConfig.PORTAL_URL = 'https://buy.test/portal';
});

test('stays hidden until a checkout link is configured', () => {
    window.AppConfig.UPGRADE_URL = '';
    document.dispatchEvent(new Event('DOMContentLoaded'));
    window.Upgrade.open();
    expect(el('upgrade-button').classList.contains('hidden')).toBe(true);
    expect(el('upgrade-modal')).toBeNull();
});

test('shows the checkout link and stores only a confirmed key', async () => {
    document.dispatchEvent(new Event('DOMContentLoaded'));
    el('upgrade-button').click();
    expect(el('upgrade-subscribe').href).toBe('https://buy.test/link');
    expect(el('upgrade-manage').href).toBe('https://buy.test/portal');

    el('upgrade-activate').click();
    expect(fetch).not.toHaveBeenCalled();

    el('upgrade-key').value = ' K ';
    fetch.mockResolvedValueOnce(answer('invalid'));
    el('upgrade-activate').click();
    await flush();
    expect(el('upgrade-status').textContent).toContain('not valid');
    expect(window.Upgrade.licenseKey()).toBeNull();

    fetch.mockRejectedValueOnce(new Error('down'));
    el('upgrade-activate').click();
    await flush();
    expect(el('upgrade-status').textContent).toContain('busy');

    fetch.mockResolvedValueOnce(answer('active'));
    el('upgrade-activate').click();
    await flush();
    expect(fetch.mock.calls[2][0]).toBe('https://proxy.test/license');
    expect(window.Upgrade.licenseKey()).toBe('K');

    el('upgrade-remove').click();
    expect(window.Upgrade.licenseKey()).toBeNull();
    el('upgrade-close').click();
    expect(el('upgrade-modal')).toBeNull();
});

test('a stored key counts only while a checkout link is configured', () => {
    store['easybin-license'] = 'K';
    expect(window.Upgrade.activeKey()).toBe('K');
    window.AppConfig.UPGRADE_URL = '';
    expect(window.Upgrade.activeKey()).toBeNull();
    window.Upgrade.remove();
    expect(window.Upgrade.licenseKey()).toBeNull();
});
