/*
 * What the station does besides looking at pictures: the buttons for common things, the
 * setup link, the PIN, the language buttons and how long an answer stays. No DOM.
 */
(function () {
    /* ---------- common things, for when the camera or the AI cannot help ---------- */

    // Twelve ids of search/items.js.
    const COMMON = Object.freeze(['pet-bottle', 'drink-can', 'glass-bottle', 'drink-carton', 'yogurt-pot', 'cardboard-box',
        'newspaper', 'banana-peel', 'tissue', 'battery', 'phone', 'paint']);
    // Where another thing is more often in the hand: { country: { replaced: instead } }.
    const SWAPS = Object.freeze({
        au: { tissue: 'paper-cup' },
        'gb-eng': { tissue: 'paper-cup' },
        us: { tissue: 'paper-cup' },
        sg: { tissue: 'paper-cup' },
        it: { tissue: 'pizza-box' },
        br: { newspaper: 'food-can' },
        co: { newspaper: 'food-can' }
    });

    const choices = region => COMMON.map(id => (SWAPS[region] && SWAPS[region][id]) || id);

    /** An entry of search/items.js as binFor() and the answer take it. */
    const asItem = (entry, language) => ({
        name: (entry.names[language] || entry.names.en)[0],
        category: entry.category,
        contaminated: entry.contaminated,
        ...(entry.dirty ? { dirty: true } : {}),
        itemId: entry.id,
        deposit: entry.deposit,
        note: entry.note,
        names: entry.names // so that the name follows a change of language
    });

    /* ---------- the setup as a link ---------- */

    const NAME_LENGTH = 40;
    const LINK_LENGTH = 8000;
    const MAX_LANGUAGES = 4;
    const SENSITIVITIES = ['low', 'medium', 'high'];

    const toBase64 = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const fromBase64 = text => new TextDecoder().decode(
        Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

    /** Bins of one region, with unknown ids, odd colours and long names left out. */
    function cleanBins(list, ids) {
        const seen = new Set();
        return (Array.isArray(list) ? list : []).filter(entry => entry && ids.includes(entry.id) && !seen.has(entry.id) && seen.add(entry.id))
            .map(entry => {
                const name = typeof entry.name === 'string' ? entry.name.replace(/[\p{Cc}\p{Cf}]/gu, '').trim() : '';
                return {
                    id: entry.id,
                    enabled: entry.enabled === true,
                    ...(typeof entry.color === 'string' && /^#[0-9a-f]{6}$/i.test(entry.color) ? { color: entry.color } : {}),
                    ...(name && name.length <= NAME_LENGTH ? { name } : {})
                };
            });
    }

    /** Only what other screens may share: never the PIN or the camera. */
    function encodeSetup(setup) {
        const { region, language, languages, autoCapture, sensitivity, speak } = setup;
        const bins = (setup.bins && setup.bins[region]) || [];
        return toBase64(JSON.stringify({ region, language, languages, autoCapture, sensitivity, speak, bins }));
    }

    /**
     * A link is not trusted: only known values come through. Null when it cannot be read or
     * names no known region. `bins` still has to pass cleanBins, once that region is loaded.
     */
    function decodeSetup(text, { regions, languages }) {
        let data;
        try {
            if (typeof text !== 'string' || text.length > LINK_LENGTH) return null;
            data = JSON.parse(fromBase64(text));
        } catch (_) {
            return null;
        }
        if (!data || !regions.includes(data.region)) return null;
        const out = { region: data.region, bins: data.bins };
        if (languages.includes(data.language)) out.language = data.language;
        const buttons = Array.isArray(data.languages) ? [...new Set(data.languages.filter(l => languages.includes(l)))] : [];
        out.languages = buttons.length ? buttons.slice(0, MAX_LANGUAGES) : null;
        if (typeof data.autoCapture === 'boolean') out.autoCapture = data.autoCapture;
        if (typeof data.speak === 'boolean') out.speak = data.speak;
        if (SENSITIVITIES.includes(data.sensitivity)) out.sensitivity = data.sensitivity;
        return out;
    }

    /* ---------- language buttons ---------- */

    /**
     * Up to four, in the app's order. Without a choice: the country's own languages and English.
     * The station's default language always has a button.
     */
    function languageButtons({ chosen, local = [], shipped, language }) {
        const wanted = (chosen && chosen.length ? chosen : [...local, 'en']).filter(l => shipped.includes(l));
        const list = [...new Set([language, ...wanted])].slice(0, MAX_LANGUAGES);
        return shipped.filter(l => list.includes(l));
    }

    /* ---------- how long an answer stays ---------- */

    const answerMs = characters => Math.round(Math.min(14000, Math.max(8000, 8000 + (characters - 180) * 35)));

    /* ---------- PIN: keeps passers-by out, not someone with access to the browser ---------- */

    const TRIES = 5;
    const WAIT_MS = 60000;
    const PIN = /^\d{4,8}$/;

    const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
    const subtle = () => (typeof crypto !== 'undefined' && crypto.subtle) || null;

    async function hashPin(pin, salt) {
        const key = await subtle().importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
        return hex(await subtle().deriveBits(
            { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
    }

    async function makePin(pin) {
        const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
        return { salt, hash: await hashPin(pin, salt) };
    }

    const checkPin = async (pin, stored) => PIN.test(pin) && (await hashPin(pin, stored.salt)) === stored.hash;

    /** The lock after another wrong try: { fails, until }. */
    function wrongTry(lock, now) {
        const fails = (lock && lock.fails) || 0;
        return fails + 1 >= TRIES ? { fails: 0, until: now + WAIT_MS } : { fails: fails + 1, until: 0 };
    }

    // A clock set back must not lock the screen for years.
    const waitSeconds = (lock, now) => Math.min(WAIT_MS / 1000, Math.max(0, Math.ceil((((lock && lock.until) || 0) - now) / 1000)));

    const api = { COMMON, SWAPS, choices, asItem, cleanBins, encodeSetup, decodeSetup, languageButtons, answerMs,
        canLock: () => Boolean(subtle()), PIN, makePin, checkPin, wrongTry, waitSeconds, MAX_LANGUAGES, NAME_LENGTH };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).quick = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
