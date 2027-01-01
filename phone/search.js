/* Typed search: what is it called? Works offline, asks no AI and counts no scan. Shown in a dialog of phone/app.js. */
(function () {
    const EasyBin = (window.EasyBin = window.EasyBin || {});
    const { html, useState } = window.htmPreact;

    /** A search result as the answer sheet takes it. */
    const asItem = ({ score, matched, id, ...hit }) => ({ ...hit, confidence: 1, why: '', typed: true });

    function ItemSearch({ language, region, t, Icon, onPick }) {
        const [query, setQuery] = useState('');

        const hits = EasyBin.searchItems(query, { lang: language });
        const asked = query.trim().length > 1;
        const submit = event => {
            event.preventDefault();
            if (hits.length) onPick(asItem(hits[0]));
        };

        return html`<form class="find" role="search" onSubmit=${submit}>
            <div class="find-box"><${Icon} name="search" />
                <input autofocus type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80"
                    aria-label=${t('searchLabel')} placeholder=${t('searchExample')} value=${query} onInput=${event => setQuery(event.target.value)} />
            </div>
            <p class="sr" role="status">${asked ? hits.length ? t('searchFound', { n: hits.length }) : t('searchNone') : ''}</p>
            ${asked && !hits.length && html`<p class="note" aria-hidden="true">${t('searchNone')}</p>`}
            <ul class="hits">${hits.map(hit => {
                const bin = EasyBin.binFor(hit, region);
                // The word that was found, when the item is shown under another one.
                const other = hit.matched.toLowerCase() !== hit.name.toLowerCase() && hit.matched;
                return html`<li key=${hit.id}><button type="button" class="hit" onClick=${() => onPick(asItem(hit))}>
                    <i style=${{ background: bin.color, color: bin.textColor }} aria-hidden="true"><${EasyBin.pieces.Icon} name=${EasyBin.pieces.binIcon(bin)} /></i>
                    <span><b>${hit.name}</b>${other && html` <small>(${other})</small>`}<small class="to">${bin.name[language]}</small></span>
                </button></li>`;
            })}</ul>
            <p class="fine">${t('searchFree')}</p>
        </form>`;
    }

    EasyBin.ItemSearch = ItemSearch;
})();
