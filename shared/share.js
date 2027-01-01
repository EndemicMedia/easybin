/* Passing an answer on, and the search for the rules of the user's own town. */
(function () {
    /** This app without ?mode=, so a shared link never opens somebody's phone as a station. */
    const address = (href = location.href) => new URL('./', href).href;

    /** Resolves to 'shared' | 'cancelled' | 'copied' | 'failed'. Must be called from a tap. */
    async function send(text) {
        const url = address();
        if (navigator.share) {
            try {
                await navigator.share({ title: 'EasyBin', text, url });
                return 'shared';
            } catch (error) {
                if (error.name === 'AbortError') return 'cancelled'; // closing the sheet is no failure
            }
        }
        try {
            await navigator.clipboard.writeText(`${text} ${url}`);
            return 'copied';
        } catch (_) {
            return 'failed';
        }
    }

    const searchUrl = words => `https://www.google.com/search?q=${encodeURIComponent(words)}`;

    const api = { address, send, searchUrl };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).share = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
