/*
 * Past answers, kept in this browser only. Also takes over the history of the old app;
 * its own copy stays where it is, so both apps keep working.
 */
(function () {
    const KEY = 'easybin-next-history';
    const OLD_KEY = 'trashSeparatorHistory_v2';
    const MAX = 100;
    const store = () => window.EasyBin.store;

    function readList(key) {
        try {
            const list = JSON.parse(localStorage.getItem(key) || '[]');
            return Array.isArray(list) ? list : [];
        } catch (_) {
            return [];
        }
    }

    const read = () => readList(KEY).filter(e => e && Array.isArray(e.items) && e.items.length);

    function write(list) {
        // A full storage drops the oldest entries instead of losing the new one.
        for (let n = Math.min(list.length, MAX); n >= 0; n--) {
            try {
                localStorage.setItem(KEY, JSON.stringify(list.slice(0, n)));
                return list.slice(0, n);
            } catch (_) { /* try with one fewer */ }
        }
        return [];
    }

    const add = entry => write([entry, ...read()]);

    const replaceItem = (id, index, item) => write(read().map(entry => (entry.id === id
        ? { ...entry, items: entry.items.map((other, i) => (i === index ? item : other)) } : entry)));

    // Whoever deletes a picture expects it to be gone, so the old app's copy goes too.
    function remove(id) {
        const old = readList(OLD_KEY);
        const rest = old.filter(entry => entry?.id !== id);
        if (rest.length < old.length) localStorage.setItem(OLD_KEY, JSON.stringify(rest));
        return write(read().filter(entry => entry.id !== id));
    }

    function clear() {
        localStorage.removeItem(OLD_KEY);
        return write([]);
    }

    /** The category that leads to the bin the old app showed. */
    function categoryOf({ primaryBin, material, itemName }) {
        const text = `${material || ''}`.toLowerCase();
        if (primaryBin === 'general-waste') return 'residual';
        if (primaryBin === 'organic') return 'organic';
        if (primaryBin === 'hazardous') {
            return /batter|akku|\bpil[ae]s?\b|\bpilhas?\b|power ?bank/i.test(`${itemName} ${text}`) ? 'battery' : 'hazardous';
        }
        if (primaryBin !== 'recyclable') return null;
        if (/paper|cardboard/.test(text)) return 'cardboard';
        if (/glass/.test(text)) return 'glass';
        if (/plastic|\bpet\b/.test(text)) return 'plastic';
        if (/metal|alumin|steel|\btin(plate)?\b/.test(text)) return 'metal';
        return 'plastic'; // the old app's packaging bin for every other recyclable
    }

    /** An entry of the old app in the new form, or null if it cannot be used. */
    function fromOld(entry) {
        const at = Date.parse(entry?.timestamp);
        const item = entry?.item;
        const category = item && categoryOf(item);
        if (!entry?.id || !at || !category || !item.itemName) return null;
        return {
            id: entry.id,
            at,
            // The country it was sorted for; entries without one follow the setting.
            ...(/^[a-z]{2}$/.test(entry.region) ? { region: entry.region } : {}),
            thumb: typeof entry.image === 'string' ? entry.image : '',
            items: [{
                name: String(item.itemName),
                category,
                confidence: Number(item.primaryConfidence) || 0,
                contaminated: item.isContaminated === true,
                dirty: item.isContaminated === true, // the old app has shown the bin for dirty things
                deposit: false
            }]
        };
    }

    /**
     * Copies what the old app has added since the last time. `shrink` makes the small picture.
     * Resolves to the new list, or null when there was nothing.
     */
    async function importOld(shrink) {
        const done = store().settings().oldHistoryUpTo || 0;
        const fresh = readList(OLD_KEY).map(fromOld).filter(entry => entry && entry.at > done);
        if (!fresh.length) return null;
        for (const entry of fresh) if (entry.thumb) entry.thumb = await shrink(entry.thumb);
        const list = read(); // after the waiting: a scan may have been added meanwhile
        const known = new Set(list.map(entry => entry.id));
        const merged = write([...list, ...fresh.filter(entry => !known.has(entry.id))].sort((a, b) => b.at - a.at));
        store().save({ oldHistoryUpTo: Math.max(...fresh.map(entry => entry.at)) });
        return merged;
    }

    const api = { read, add, replaceItem, remove, clear, fromOld, importOld };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).history = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
