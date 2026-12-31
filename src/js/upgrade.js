/**
 * Subscription upgrade: a checkout link and a place to enter the key bought
 * there. The proxy checks the key; nothing here grants anything by itself.
 */
(function () {
    const STORAGE_KEY = 'easybin-license';

    const licenseKey = () => localStorage.getItem(STORAGE_KEY) || null;
    const configured = () => Boolean(window.AppConfig?.UPGRADE_URL);
    const text = () => translations[document.documentElement.lang] || translations.en;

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

    function close() {
        const modal = document.getElementById('upgrade-modal');
        if (modal) window.Dialogs.close(modal);
    }

    function open() {
        if (!configured()) return;
        close();
        const t = text();
        const modal = document.createElement('div');
        modal.id = 'upgrade-modal';
        modal.className = 'fixed inset-0 bg-black bg-opacity-50 hidden items-center justify-center z-50 p-4';
        modal.innerHTML = `
            <div class="bg-white text-gray-900 p-6 rounded-2xl max-w-md w-full" role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
                <div class="flex justify-between items-center mb-3">
                    <h2 id="upgrade-title" class="text-xl font-bold"></h2>
                    <button id="upgrade-close" data-dialog-close class="w-11 h-11 flex-shrink-0 text-2xl text-gray-500 rounded-full">×</button>
                </div>
                <p id="upgrade-text" class="text-sm text-gray-600 mb-4"></p>
                <a id="upgrade-subscribe" target="_blank" rel="noopener" class="block text-center bg-green-600 text-white rounded-lg p-3 font-semibold mb-4"></a>
                <label for="upgrade-key" class="block text-sm font-medium mb-1"></label>
                <input id="upgrade-key" type="text" autocomplete="off" class="w-full p-3 rounded-lg border border-gray-300 mb-2">
                <div class="flex gap-2">
                    <button id="upgrade-activate" class="flex-1 bg-blue-500 text-white rounded-lg p-2"></button>
                    <button id="upgrade-remove" class="bg-gray-200 rounded-lg p-2"></button>
                </div>
                <p id="upgrade-status" class="text-sm mt-3" role="status"></p>
                <a id="upgrade-manage" target="_blank" rel="noopener" class="text-sm text-blue-600 hover:underline"></a>
            </div>`;
        document.body.appendChild(modal);

        const el = id => modal.querySelector(`#${id}`);
        el('upgrade-close').setAttribute('aria-label', t.close);
        el('upgrade-title').textContent = t.upgradeTitle;
        el('upgrade-text').textContent = t.upgradeText;
        el('upgrade-subscribe').textContent = t.upgradeSubscribe;
        el('upgrade-subscribe').href = window.AppConfig.UPGRADE_URL;
        modal.querySelector('label').textContent = t.upgradeKeyLabel;
        el('upgrade-activate').textContent = t.upgradeActivate;
        el('upgrade-remove').textContent = t.upgradeRemove;
        if (window.AppConfig.PORTAL_URL) {
            el('upgrade-manage').textContent = t.upgradeManage;
            el('upgrade-manage').href = window.AppConfig.PORTAL_URL;
        }
        el('upgrade-key').value = licenseKey() || '';

        const say = message => { el('upgrade-status').textContent = message; };
        window.Dialogs.open(modal, { onClose: () => modal.remove() });
        el('upgrade-remove').addEventListener('click', () => {
            remove();
            el('upgrade-key').value = '';
            say('');
        });
        el('upgrade-activate').addEventListener('click', async () => {
            const key = el('upgrade-key').value.trim();
            if (!key) return;
            say('…');
            const status = await activate(key);
            if (status === 'active') {
                say(t.upgradeActive);
            } else {
                say(status === 'invalid' ? t.upgradeInvalid : t.errorScanBusy);
            }
        });
    }

    // The key counts only while there is something to buy, and goes only to our proxy.
    const activeKey = () => (configured() ? licenseKey() : null);

    window.Upgrade = { licenseKey, activeKey, configured, activate, remove, open };

    document.addEventListener('DOMContentLoaded', () => {
        const button = document.getElementById('upgrade-button');
        if (!button || !configured()) return;
        button.classList.remove('hidden');
        button.addEventListener('click', open);
    });
})();
