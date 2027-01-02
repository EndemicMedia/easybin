/**
 * Subscription upgrade: keeps the key bought at the checkout link. The dialog is in
 * phone/app.js. The proxy checks the key; nothing here grants anything by itself.
 */
(function () {
    const STORAGE_KEY = 'easybin-license';

    const licenseKey = () => localStorage.getItem(STORAGE_KEY) || null;
    const configured = () => Boolean(window.AppConfig?.UPGRADE_URL);

    async function check(key) {
        const url = new URL('license', window.AppConfig.SCAN_ENDPOINT);
        const response = await fetch(url.href, { method: 'POST', headers: { 'X-License-Key': key } });
        if (!response.ok) return 'unknown';
        return (await response.json()).status;
    }

    /** 'active' (and stored) | 'invalid' | 'unknown' when the check itself did not work. */
    async function activate(key) {
        const status = await check(key).catch(() => 'unknown');
        if (status === 'active') {
            localStorage.setItem(STORAGE_KEY, key);
            window.dispatchEvent(new Event('easybin:license'));
        }
        return status;
    }

    function remove() {
        localStorage.removeItem(STORAGE_KEY);
        window.dispatchEvent(new Event('easybin:license'));
    }

    // The key counts only while there is something to buy, and goes only to our proxy.
    const activeKey = () => (configured() ? licenseKey() : null);

    window.Upgrade = { licenseKey, activeKey, configured, activate, remove };
})();
