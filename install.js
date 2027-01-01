/*
 * Home-screen install: registers the service worker and tells the phone layout how this
 * browser can install the app. Loaded early, because Chrome may fire its event at once.
 */
(function () {
    let deferred = null; // Android / desktop Chromium: the saved beforeinstallprompt event
    let installed = false;
    const listeners = new Set();
    const changed = () => listeners.forEach(listener => listener());

    const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

    /** null when this is not iOS, else which instructions fit: 'safari' | 'browser' | 'inapp'. */
    function iosKind(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
        // iPadOS asks for desktop sites and calls itself a Mac; only the touch screen tells.
        if (!/iPhone|iPad|iPod/.test(ua) && !(/Macintosh/.test(ua) && touchPoints > 1)) return null;
        // Apps that show pages inside themselves offer no "Add to Home Screen".
        // A web view also gives itself away by leaving out "Safari/".
        if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Twitter|LinkedInApp|Snapchat|musical_ly|TikTok|BytedanceWebview|Pinterest|GSA\//.test(ua) || !/Safari\//.test(ua)) return 'inapp';
        if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|Ddg\//.test(ua)) {
            // Other browsers can add to the home screen from iOS 16.4; before that only Safari.
            const version = ua.match(/OS (\d+)_(\d+)/);
            const old = version && (+version[1] < 16 || (+version[1] === 16 && +version[2] < 4));
            return old ? 'inapp' : 'browser';
        }
        return 'safari';
    }

    /** null (nothing to offer) | 'prompt' | 'ios-safari' | 'ios-browser' | 'ios-inapp' */
    function state() {
        if (installed || standalone()) return null;
        if (deferred) return 'prompt';
        const ios = iosKind();
        return ios ? `ios-${ios}` : null;
    }

    async function prompt() {
        const event = deferred;
        if (!event) return;
        deferred = null; // an event can be used once
        changed();
        await event.prompt();
    }

    window.addEventListener('beforeinstallprompt', event => {
        // Also keeps Chrome's own banner away, on the station screen too.
        event.preventDefault();
        deferred = event;
        changed();
    });
    window.addEventListener('appinstalled', () => {
        installed = true;
        deferred = null;
        changed();
    });

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('sw.js', { scope: './' })
                // Who used the preview at next/ still has its worker: its update removes it and its files.
                .then(() => navigator.serviceWorker.getRegistration('next/'))
                .then(preview => preview?.scope.endsWith('/next/') && preview.update())
                .catch(error => console.warn('Offline use is not available:', error.message));
        });
    }

    const subscribe = listener => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    };

    (window.EasyBin = window.EasyBin || {}).install = { state, prompt, subscribe, iosKind };
})();
