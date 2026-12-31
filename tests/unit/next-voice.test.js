const { createVoice } = require('../../next/modules/voice.js');

class FakeUtterance {
    constructor(text) {
        this.text = text;
    }
}

function fakeEngine(voices = []) {
    const listeners = {};
    return {
        speaking: false,
        voices,
        getVoices: jest.fn(() => voices),
        speak: jest.fn(),
        cancel: jest.fn(),
        addEventListener: jest.fn((name, fn) => { (listeners[name] = listeners[name] || []).push(fn); }),
        removeEventListener: jest.fn((name, fn) => { listeners[name] = (listeners[name] || []).filter(f => f !== fn); }),
        fire(name) { (listeners[name] || []).slice().forEach(fn => fn()); }
    };
}

const voice = (name, lang, localService = true) => ({ name, lang, localService });

function enabledVoice(voices) {
    const engine = fakeEngine(voices);
    const api = createVoice({ engine, Utterance: FakeUtterance });
    api.setEnabled(true);
    return { api, engine };
}

describe('voice guidance', () => {
    test('a tap unlocks the voice once, silently, and only when voice is wanted', () => {
        const engine = fakeEngine([voice('Anna', 'de-DE')]);
        const api = createVoice({ engine, Utterance: FakeUtterance });
        api.unlock();
        expect(engine.speak).not.toHaveBeenCalled();
        api.setEnabled(true);
        api.unlock();
        api.unlock();
        expect(engine.speak.mock.calls.map(([utterance]) => utterance.text)).toEqual(['']);
    });

    afterEach(() => {
        jest.useRealTimers();
        delete global.speechSynthesis;
        delete global.SpeechSynthesisUtterance;
    });

    test('is off by default and speaks nothing until switched on', () => {
        const engine = fakeEngine([voice('Amélie', 'fr-FR')]);
        const api = createVoice({ engine, Utterance: FakeUtterance });

        expect(api.isEnabled()).toBe(false);
        expect(api.speak('Gelber Sack', 'fr')).toEqual({ ok: false, reason: 'disabled' });
        expect(engine.speak).not.toHaveBeenCalled();
    });

    test('speaks in the requested language with a matching voice, cancelling any earlier speech first', () => {
        const { api, engine } = enabledVoice([voice('Anna', 'de-DE'), voice('Amélie', 'fr-FR')]);

        const result = api.speak('  Put   the  glass   in the bin.  ', 'fr');

        expect(result).toEqual({ ok: true, reason: 'spoken', voice: 'Amélie', lang: 'fr-FR', truncated: false });
        expect(engine.cancel).toHaveBeenCalledTimes(1);
        expect(engine.cancel.mock.invocationCallOrder[0]).toBeLessThan(engine.speak.mock.invocationCallOrder[0]);
        const utterance = engine.speak.mock.calls[0][0];
        expect(utterance).toBeInstanceOf(FakeUtterance);
        expect(utterance.text).toBe('Put the glass in the bin.');
        expect(utterance.voice.name).toBe('Amélie');
        expect(utterance.lang).toBe('fr-FR');
    });

    test('prefers the exact regional voice, then a local voice of the same language', () => {
        const voices = [voice('Remote PT', 'pt-PT', false), voice('Local PT', 'pt-PT'), voice('Local BR', 'pt-BR')];
        const api = createVoice({ engine: fakeEngine(voices), Utterance: FakeUtterance });

        expect(api.voiceFor('pt_BR').name).toBe('Local BR');
        expect(api.voiceFor('pt').name).toBe('Local PT');
        expect(api.voiceFor('pt-pt').name).toBe('Local PT');
    });

    test('uses a same-language remote voice only when no local one exists', () => {
        const api = createVoice({ engine: fakeEngine([voice('Remote DE', 'de-DE', false)]), Utterance: FakeUtterance });
        expect(api.voiceFor('de').name).toBe('Remote DE');
    });

    test('never uses a voice in another language', () => {
        const engine = fakeEngine([voice('Samantha', 'en-US')]);
        const api = createVoice({ engine, Utterance: FakeUtterance });
        api.setEnabled(true);

        expect(api.available('de')).toBe(false);
        expect(api.voiceFor('de')).toBeNull();
        expect(api.speak('Gelbe Tonne', 'de')).toEqual({ ok: false, reason: 'no-voice' });
        expect(engine.speak).not.toHaveBeenCalled();
    });

    test('reports no voice for an empty or missing language tag', () => {
        const api = createVoice({ engine: fakeEngine([voice('Samantha', 'en-US')]), Utterance: FakeUtterance });
        expect(api.voiceFor('')).toBeNull();
        expect(api.voiceFor(undefined)).toBeNull();
    });

    test('reports unsupported when the browser has no speech engine', () => {
        const api = createVoice({ engine: null, Utterance: null });
        api.setEnabled(true);

        expect(api.supported()).toBe(false);
        expect(api.available('en')).toBe(false);
        expect(api.speak('Hello', 'en')).toEqual({ ok: false, reason: 'unsupported' });
        expect(api.stop()).toBe(false);
    });

    test('treats a voice list that throws as an empty list', () => {
        const engine = fakeEngine();
        engine.getVoices = jest.fn(() => { throw new Error('boom'); });
        const api = createVoice({ engine, Utterance: FakeUtterance });
        api.setEnabled(true);

        expect(api.voices()).toEqual([]);
        expect(api.speak('Hello', 'en')).toEqual({ ok: false, reason: 'no-voice' });
    });

    test('ignores empty text', () => {
        const { api, engine } = enabledVoice([voice('Samantha', 'en-US')]);

        expect(api.speak('   \n  ', 'en')).toEqual({ ok: false, reason: 'empty' });
        expect(api.speak(undefined, 'en')).toEqual({ ok: false, reason: 'empty' });
        expect(engine.speak).not.toHaveBeenCalled();
    });

    test('cuts overlong text at a word boundary and says so', () => {
        const { api, engine } = enabledVoice([voice('Samantha', 'en-US')]);
        const long = 'word '.repeat(300).trim();

        const result = api.speak(long, 'en');

        expect(result.ok).toBe(true);
        expect(result.truncated).toBe(true);
        const spoken = engine.speak.mock.calls[0][0].text;
        expect(spoken.length).toBeLessThanOrEqual(api.MAX_CHARS);
        expect(spoken.endsWith('word')).toBe(true);
    });

    test('waits for a late voice list and resolves when it arrives', async () => {
        const engine = fakeEngine([]);
        const api = createVoice({ engine, Utterance: FakeUtterance });
        const pending = api.waitForVoices(5000);

        engine.voices.push(voice('Samantha', 'en-US'));
        engine.fire('voiceschanged');

        await expect(pending).resolves.toEqual([voice('Samantha', 'en-US')]);
        expect(engine.removeEventListener).toHaveBeenCalledWith('voiceschanged', expect.any(Function));
    });

    test('stops waiting for voices after the timeout', async () => {
        jest.useFakeTimers();
        const engine = fakeEngine([]);
        const api = createVoice({ engine, Utterance: FakeUtterance });
        const pending = api.waitForVoices(1000);

        jest.advanceTimersByTime(1000);

        await expect(pending).resolves.toEqual([]);
    });

    test('returns at once when voices are already loaded', async () => {
        const api = createVoice({ engine: fakeEngine([voice('Samantha', 'en-US')]), Utterance: FakeUtterance });
        await expect(api.waitForVoices()).resolves.toHaveLength(1);
    });

    test('stop cancels speech on demand, and switching off stops it too', () => {
        const { api, engine } = enabledVoice([voice('Samantha', 'en-US')]);
        engine.speak.mockClear();
        engine.cancel.mockClear();

        expect(api.stop()).toBe(true);
        expect(engine.cancel).toHaveBeenCalledTimes(1);

        api.setEnabled(false);
        expect(engine.cancel).toHaveBeenCalledTimes(2);
        expect(api.isEnabled()).toBe(false);
    });

    test('reports whether the engine is speaking', () => {
        const engine = fakeEngine([voice('Samantha', 'en-US')]);
        const api = createVoice({ engine, Utterance: FakeUtterance });
        expect(api.isSpeaking()).toBe(false);
        engine.speaking = true;
        expect(api.isSpeaking()).toBe(true);
    });

    test('uses the browser globals when no engine is passed', () => {
        global.speechSynthesis = fakeEngine([voice('Samantha', 'en-US')]);
        global.SpeechSynthesisUtterance = FakeUtterance;

        const api = createVoice();
        api.setEnabled(true);

        expect(api.supported()).toBe(true);
        expect(api.speak('Hello there', 'en-US').ok).toBe(true);
        expect(global.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    });
});
