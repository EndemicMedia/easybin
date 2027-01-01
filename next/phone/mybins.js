/* My bins: where the user's town sorts something differently. Shown in a dialog of phone/app.js, which loads this file. */
(function () {
    const EasyBin = (window.EasyBin = window.EasyBin || {});
    const { html, useState, useEffect, useRef } = window.htmPreact;

    /** region: whose bins; category: the row to start at, when it was opened from an answer. */
    function MyBins({ region, category, language, country, t, onChange }) {
        const { packs } = EasyBin;
        const [routes, setRoutes] = useState(null); // where things go without the user's changes
        const [status, setStatus] = useState('');
        const form = useRef();
        const focus = row => form.current?.querySelector(`#mine-${row}`)?.focus();

        useEffect(() => { packs.load(region, [language]).then(pack => setRoutes(pack.routes)); }, [region]);
        useEffect(() => { if (routes && category) focus(category); }, [routes]);
        if (!routes) return null;

        // Batteries, electrical items and chemicals are not up for change, and nothing else may go to their drop-off points.
        const rows = packs.CATEGORIES.filter(row => row !== 'unknown' && !packs.DANGEROUS.includes(row));
        const own = packs.overrides(region);
        const changed = rows.filter(row => own[row]);
        const bins = packs.binsFor(region).map(bin => ({ ...bin, key: bin.id.slice(region.length + 1) }));
        const offered = bins.filter(bin => bin.kind === 'bin' || rows.some(row => routes[row] === bin.key));
        const nameOf = bin => bin.name[language];
        const ask = packs.binFor({ category: 'unknown' }, region);
        const usual = row => bins.find(bin => bin.key === routes[row]);

        const set = (row, key) => {
            packs.setOverride(region, row, key || null);
            setStatus(key ? 'mineSaved' : 'mineGone');
            onChange();
        };
        const resetAll = () => {
            changed.forEach(row => packs.setOverride(region, row, null));
            setStatus('mineGone');
            onChange();
            focus(rows[0]); // the button that had focus is gone
        };

        return html`<div class="mybins" ref=${form}>
            <p>${changed.length ? t('mineSome', { region: country }) : t('mineEmpty')}</p>
            <ul>${rows.map(row => {
                const now = bins.find(bin => bin.key === own[row]) || usual(row) || ask;
                const standard = usual(row);
                return html`<li key=${row} class=${own[row] ? 'changed' : ''}>
                    <label for=${`mine-${row}`}>${t(`cat_${row}`)}</label>
                    <div>
                        <i style=${{ background: now.color }} aria-hidden="true"></i>
                        <select id=${`mine-${row}`} aria-describedby=${own[row] ? `mine-own-${row}` : undefined} onChange=${event => set(row, event.target.value)}>
                            <option value="" selected=${!own[row]}>${t('mineStandard', { bin: standard ? nameOf(standard) : t('mineNoRule') })}</option>
                            ${offered.filter(bin => bin !== standard).map(bin => html`<option key=${bin.key} value=${bin.key} selected=${bin.key === own[row]}>${nameOf(bin)}</option>`)}
                        </select>
                    </div>
                    ${own[row] && html`<p class="fine"><span id=${`mine-own-${row}`}>${t('mineOwn')}</span>
                        <button type="button" aria-label=${t('mineReset', { name: t(`cat_${row}`) })} onClick=${() => { set(row, null); focus(row); }}>${t('mineUndo')}</button></p>`}
                </li>`;
            })}</ul>
            <p class="status" role="status">${status && t(status)}</p>
            ${changed.length > 0 && html`<button type="button" class="secondary" onClick=${resetAll}>${t('mineResetAll')}</button>`}
            <p class="fine">${t('mineSafe')}</p>
        </div>`;
    }

    EasyBin.MyBins = MyBins;
})();
