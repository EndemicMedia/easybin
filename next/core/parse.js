/** Reads the model's answer. Needs packs.js loaded first (for CATEGORIES). */
(function () {
    const node = typeof module !== 'undefined' && module.exports;

    function readJSON(text) {
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start === -1 || end <= start) throw new Error('No JSON object in the answer');
        // Models sometimes add a code fence or a sentence around the object.
        return JSON.parse(text.slice(start, end + 1));
    }

    function readItem(raw, index, categories) {
        if (!raw || typeof raw !== 'object' || typeof raw.category !== 'string') {
            throw new Error(`Invalid item ${index}: missing category`);
        }
        const given = raw.category.trim().toLowerCase();
        // A category we have no rule for must not be guessed into a bin.
        const category = categories.indexOf(given) === -1 ? 'unknown' : given;
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        if (!name && category !== 'unknown') throw new Error(`Invalid item ${index}: missing name`);
        // The one thing some countries treat unlike the rest of its category; "pizza" is the same word everywhere.
        const pizzaBox = category === 'cardboard' && /pizza/i.test(name);
        const confidence = Number(raw.confidence);
        return {
            name,
            why: typeof raw.why === 'string' ? raw.why.trim() : '',
            category,
            confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
            contaminated: raw.contaminated === true,
            deposit: raw.deposit === true,
            ...(pizzaBox ? { itemId: 'pizza-box' } : {})
        };
    }

    function parseScan(text) {
        if (typeof text !== 'string' || !text.trim()) throw new Error('Empty answer');
        const data = readJSON(text);
        if (!data || !Array.isArray(data.items)) throw new Error('Missing items array');
        const { CATEGORIES } = node ? require('./packs.js') : window.EasyBin;
        return { items: data.items.map((item, i) => readItem(item, i, CATEGORIES)) };
    }

    if (typeof window !== 'undefined') Object.assign(window.EasyBin = window.EasyBin || {}, { parseScan });
    if (node) module.exports = { parseScan };
})();
