/**
 * Voice guidance: read a short answer aloud with the browser's Web Speech API.
 * Off by default. Speaks only in a language the device has a voice for; never
 * picks a voice in another language. Prefers local voices, because remote ones
 * may send the text to a vendor. Stop cancels whatever is being spoken.
 */
(function () {
    const MAX_CHARS = 600;

    // 'fr_FR' -> 'fr-fr'; '' for anything that is not text.
    function normalizeLang(tag) {
        return typeof tag === 'string' ? tag.trim().replace(/_/g, '-').toLowerCase() : '';
    }

    function primaryLang(tag) {
        return normalizeLang(tag).split('-')[0];
    }

    // Collapse whitespace and cut overlong text at a word boundary.
    function cleanText(text) {
        const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
        if (clean.length <= MAX_CHARS) return { text: clean, truncated: false };
        const cut = clean.slice(0, MAX_CHARS);
        const lastSpace = cut.lastIndexOf(' ');
        return { text: (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim(), truncated: true };
    }

    /**
     * @param {object} [options]
     * @param {object|null} [options.engine] speechSynthesis-like object; defaults to the global one
     * @param {Function|null} [options.Utterance] SpeechSynthesisUtterance-like constructor; defaults to the global one
     */
    function createVoice(options = {}) {
        const engine = 'engine' in options ? options.engine
            : (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null);
        const Utterance = 'Utterance' in options ? options.Utterance
            : (typeof SpeechSynthesisUtterance !== 'undefined' ? SpeechSynthesisUtterance : null);
        let enabled = false;
        let unlocked = false;

        function supported() {
            return Boolean(engine && Utterance && typeof engine.speak === 'function');
        }

        // Voices may be empty for a while after load; read them each time.
        function voices() {
            if (!engine || typeof engine.getVoices !== 'function') return [];
            try {
                return Array.from(engine.getVoices() || []);
            } catch (_) {
                return [];
            }
        }

        /**
         * Best voice for a language, or null. Order: local and exact match, local and
         * same language, then remote voices in the same order. Never another language.
         */
        function voiceFor(lang, list = voices()) {
            const want = normalizeLang(lang);
            if (!want) return null;
            const base = primaryLang(want);
            const exact = v => normalizeLang(v.lang) === want;
            const same = v => primaryLang(v.lang) === base;
            const local = v => v.localService === true;
            return list.find(v => local(v) && exact(v))
                || list.find(v => local(v) && same(v))
                || list.find(exact)
                || list.find(same)
                || null;
        }

        // Resolves with the voice list once it is filled, or with whatever is there after timeoutMs.
        function waitForVoices(timeoutMs = 1500) {
            if (voices().length || !engine || typeof engine.addEventListener !== 'function') {
                return Promise.resolve(voices());
            }
            return new Promise(resolve => {
                let timer = null;
                const done = () => {
                    clearTimeout(timer);
                    engine.removeEventListener('voiceschanged', done);
                    resolve(voices());
                };
                engine.addEventListener('voiceschanged', done);
                timer = setTimeout(done, timeoutMs);
            });
        }

        // True when speaking in this language is possible now.
        function available(lang) {
            return supported() && voiceFor(lang) !== null;
        }

        function isEnabled() {
            return enabled;
        }

        function setEnabled(on) {
            enabled = Boolean(on);
            if (!enabled) stop();
            return enabled;
        }

        /**
         * Speak text in a language. Returns { ok, reason, voice?, lang?, truncated? }
         * where reason is one of: 'spoken', 'disabled', 'empty', 'unsupported', 'no-voice'.
         */
        function speak(text, lang) {
            if (!enabled) return { ok: false, reason: 'disabled' };
            const { text: clean, truncated } = cleanText(text);
            if (!clean) return { ok: false, reason: 'empty' };
            if (!supported()) return { ok: false, reason: 'unsupported' };
            const voice = voiceFor(lang);
            if (!voice) return { ok: false, reason: 'no-voice' };

            engine.cancel();
            const utterance = new Utterance(clean);
            utterance.voice = voice;
            utterance.lang = voice.lang;
            engine.speak(utterance);
            return { ok: true, reason: 'spoken', voice: voice.name, lang: voice.lang, truncated };
        }

        /**
         * iPhones speak only after a tap. Called from the tap that starts a scan, this lets
         * the answer be spoken when it arrives seconds later.
         */
        function unlock() {
            if (unlocked || !enabled || !supported()) return;
            unlocked = true;
            engine.speak(new Utterance(''));
        }

        // Stops speech on demand; returns true when there was an engine to stop.
        function stop() {
            if (!engine || typeof engine.cancel !== 'function') return false;
            engine.cancel();
            return true;
        }

        function isSpeaking() {
            return Boolean(engine && engine.speaking);
        }

        return { supported, voices, voiceFor, waitForVoices, available, isEnabled, setEnabled, unlock, speak, stop, isSpeaking, MAX_CHARS };
    }

    const api = { createVoice };
    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, api);
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
