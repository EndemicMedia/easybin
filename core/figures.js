/* Feeds the impact figures both apps share (src/js/impact.js, same storage). */
(function () {
    const binFor = (item, region) => window.EasyBin.binFor(item, region);

    /** An item as impact.js knows it, by the bin it really goes to. */
    function shape(item, region) {
        const bin = binFor(item, region);
        const goesWith = category => bin.id === binFor({ category }, region).id;
        // A spray can or cleaner that is not known to be empty goes where hazardous waste goes;
        // in some countries an empty one does too.
        const mayHoldDanger = ['cleaner', 'aerosol'].includes(item.kind) && item.dirty !== false;
        if (['battery', 'electronics', 'hazardous'].includes(item.category) || mayHoldDanger || (!bin.ask && goesWith('hazardous'))) return { primaryBin: 'hazardous' };
        if (bin.ask || goesWith('unknown') || goesWith('residual')) return { primaryBin: 'general-waste' };
        if (goesWith('organic')) return { primaryBin: 'organic' };
        return { primaryBin: 'recyclable', material: item.category };
    }

    const record = (items, region) => items.forEach(item => window.Impact.recordScan(shape(item, region)));

    const correct = (before, after, region) => window.Impact.correct(shape(before, region), shape(after, region));

    /** Once: scans made in this app before it kept figures. */
    function backfill(entries, region) {
        const { store } = window.EasyBin;
        if (store.settings().figuresKept) return;
        const items = entries.flatMap(entry => entry.items);
        if (items.length) window.Impact.addPast(items.map(item => shape(item, region)));
        store.save({ figuresKept: true });
    }

    const milestones = stats => [
        { key: 'milestone1', reached: stats.items >= 1 },
        { key: 'milestone10', reached: stats.items >= 10 },
        { key: 'milestone100', reached: stats.items >= 100 },
        { key: 'milestoneWeek', reached: stats.streak >= 7 }
    ];

    const api = { shape, record, correct, backfill, milestones };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).figures = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
