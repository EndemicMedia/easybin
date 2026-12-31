/**
 * Impact figures. Everything is derived from recorded scans with fixed factors:
 * the same scans always give the same numbers.
 */
(function () {
    const STORAGE_KEY = 'easybin-impact-v1';

    // Rough kg CO2e avoided per typical household item when it is recycled or
    // composted instead of landfilled. Estimates for motivation, not accounting.
    const CO2_KG = { metal: 0.13, paper: 0.10, glass: 0.06, plastic: 0.04, organic: 0.02, other: 0.05 };

    const emptyStats = () => ({ items: 0, co2Kg: 0, confirmed: 0, rejected: 0, streak: 0, lastDay: null });

    /** The bin an item really goes to: dirty recyclables are general waste. */
    function effectiveBin(item) {
        return item.primaryBin === 'recyclable' && item.isContaminated === true ? 'general-waste' : item.primaryBin;
    }

    function materialGroup(material) {
        const text = String(material || '').toLowerCase();
        if (/paper|cardboard/.test(text)) return 'paper';
        if (/glass/.test(text)) return 'glass';
        if (/plastic|\bpet\b|hdpe|polypropylene/.test(text)) return 'plastic';
        if (/metal|alumin|steel|\btin\b/.test(text)) return 'metal';
        return 'other';
    }

    function co2For(item) {
        const bin = effectiveBin(item);
        if (bin === 'organic') return CO2_KG.organic;
        if (bin === 'recyclable') return CO2_KG[materialGroup(item.material)];
        return 0;
    }

    const dayOf = date => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

    function addScan(stats, item, now = new Date()) {
        if (!item || item.primaryBin === 'error') return stats;
        const today = dayOf(now);
        const yesterday = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
        let streak = stats.streak;
        if (stats.lastDay !== today) streak = stats.lastDay === yesterday ? streak + 1 : 1;
        return {
            ...stats,
            items: stats.items + 1,
            co2Kg: Math.round((stats.co2Kg + co2For(item)) * 100) / 100,
            streak,
            lastDay: today
        };
    }

    function addFeedback(stats, isCorrect) {
        const key = isCorrect ? 'confirmed' : 'rejected';
        return { ...stats, [key]: stats[key] + 1 };
    }

    /** The user corrected an item: only the CO2 estimate changes. */
    function correct(stats, before, after) {
        const co2Kg = Math.round((stats.co2Kg - co2For(before) + co2For(after)) * 100) / 100;
        return { ...stats, co2Kg: Math.max(0, co2Kg) };
    }

    /** Scans from an earlier time: they do not touch the streak. */
    function addPast(stats, items) {
        const co2Kg = items.reduce((sum, item) => sum + co2For(item), stats.co2Kg);
        return { ...stats, items: stats.items + items.length, co2Kg: Math.round(co2Kg * 100) / 100 };
    }

    /** Share of rated answers the user marked correct; null until something is rated. */
    function accuracy(stats) {
        const rated = stats.confirmed + stats.rejected;
        return rated ? Math.round((stats.confirmed / rated) * 100) : null;
    }

    function load() {
        try {
            return { ...emptyStats(), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
        } catch (_) {
            return emptyStats();
        }
    }

    function save(stats) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
        } catch (error) {
            console.warn('Could not save impact figures:', error.message);
        }
    }

    function render(stats = load()) {
        const set = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };
        const rate = accuracy(stats);
        set('items-sorted', String(stats.items));
        set('co2-saved', stats.co2Kg.toFixed(2));
        set('accuracy-rate', rate === null ? '–' : String(rate));
    }

    function update(change) {
        const stats = change(load());
        save(stats);
        render(stats);
        return stats;
    }

    const api = {
        effectiveBin, materialGroup, co2For, emptyStats, addScan, addFeedback, accuracy, load, render,
        recordScan: item => update(stats => addScan(stats, item)),
        recordFeedback: isCorrect => update(stats => addFeedback(stats, isCorrect)),
        correct: (before, after) => update(stats => correct(stats, before, after)),
        addPast: items => update(stats => addPast(stats, items))
    };
    if (typeof window !== 'undefined') window.Impact = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
