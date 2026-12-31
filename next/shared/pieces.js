/* Drawings and the row of bins, used by the station and by the desktop view. */
(function () {
    // One family of line pictograms on a 24 grid.
    const ICONS = {
        // what goes into a bin; the key is the bin id without its region
        paper: 'M6 3h8.5L19 7.500V21H6zM14.5 3v4.500H19M9.5 12h6M9.5 16h6',
        packaging: 'M10 2.500h4v3.300c1.9.9 2.7 2.2 2.7 4.200v9.500a2 2 0 0 1-2 2H9.300a2 2 0 0 1-2-2V10c0-2 .8-3.3 2.7-4.200zM7.3 11.500h9.400M7.3 16.500h9.4',
        glass: 'M8 3h8v3H8zM8.5 6C6.9 7 6 8 6 9.800V19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9.800C18 8 17.1 7 15.5 6M9.5 11.500v5',
        metal: 'M6.5 5.500a5.5 2.5 0 0 1 11 0 5.5 2.5 0 0 1-11 0zM6.5 5.500v13a5.5 2.5 0 0 0 11 0v-13',
        organic: 'M5.5 18.500C3 9.5 9 4 20 4c0 11-5.5 17-14.5 14.500zM4 21c2-6 5-9 9.5-11.5',
        residual: 'M4.5 7h15M9.5 7V4h5v3M6.5 7l1 14h9l1-14M10.5 11v6M13.5 11v6',
        recycling: 'M19.5 10.500a7.7 7.7 0 0 0-14-3M4.5 13.500a7.7 7.7 0 0 0 14 3M5 3v4.500h4.500M19 21v-4.500h-4.5',
        battery: 'M3 7.500h15.500v9H3zM21.5 10.500v3M11.5 9.500l-2.3 2.800h3.600l-2.3 2.7',
        electronics: 'M8.5 3v5M15.5 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4.5',
        hazardous: 'M12 3.500L2.5 20.500h19zM12 10v5M12 17.600v.2',
        textile: 'M9 3.500L3 6.500l2 4.7 2-.8v10.100h10V10.400l2 .8 2-4.7-6-3c-1 2.2-5 2.2-6 0z',
        deposit: 'M4 4.500V10h5.500M4.5 10a8.2 8.2 0 1 1-.6 4.5',
        // the three steps
        show: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 8h6v8H9z',
        still: 'M12 21.500a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9.500v4M9.5 2.500h5',
        drop: 'M3.5 11h4M16.5 11h4M5.5 11l1.2 10.500h10.600L18.5 11M12 2.500v12M8.5 11l3.5 3.5 3.5-3.5',
        // states
        looking: 'M10.5 17.500a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.5 15.500l5.5 5.5',
        unsure: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.700c0-3.3 5-3.3 5 0 0 2-2.5 2-2.5 4M12 16.900v.2',
        offline: 'M3 9.500a13.5 13.5 0 0 1 18 0M6.5 13.500a8.5 8.5 0 0 1 11 0M12 18.400v.2M4 3.500l16 17',
        busy: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.200l3.5 2',
        failed: 'M19.5 12a7.5 7.5 0 1 1-2.3-5.400L19.5 9M19.5 4v5h-5',
        limit: 'M4 5.500h16V20.500H4zM4 10.500h16M8.5 3v4.500M15.5 3v4.500M9 15.500h6',
        noCamera: 'M3.5 7.500h4l1.8-2.500h5.400l1.8 2.500h4v11.500h-17zM12 16.200a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.600zM3.5 3l17 18.5',
        arrow: 'M12 2v18.500M4 12.500l8 8 8-8'
    };
    ICONS.plastic = ICONS.packaging;
    ICONS.compost = ICONS.organic;
    ICONS.trash = ICONS.residual;

    function Icon({ name, className = 'icon' }) {
        const { html } = window.htmPreact;
        return html`<svg class=${className} viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[name] || ICONS.residual}/></svg>`;
    }

    // bin.icon is set where the bin's own name has no pictogram.
    const binIcon = bin => bin.icon || bin.id.slice(bin.id.indexOf('-') + 1);

    function Logo() {
        const { html } = window.htmPreact;
        return html`<svg class="logo-mark" viewBox="0 0 48 48" aria-hidden="true">
            <rect width="48" height="48" rx="9"/>
            <path d="M11 16h26M14.5 16l2 21h15l2-21M19 26l4 4 7-8"/>
        </svg>`;
    }

    function BinRow({ bins, target }) {
        const { html } = window.htmPreact;
        return html`<ol class="binrow" style=${`--count:${bins.length}`}>
            ${bins.map(bin => html`<li key=${bin.id} data-bin=${bin.id} class=${bin.id === target ? 'bin is-target' : target ? 'bin is-other' : 'bin'}
                    style=${`--bin:${bin.color};--bin-text:${bin.textColor}`} aria-current=${bin.id === target ? 'true' : undefined}>
                ${bin.id === target && html`<${Icon} name="arrow" className="arrow"/>`}
                <${Icon} name=${binIcon(bin)}/>
                <span class="bin-name">${bin.name}</span>
            </li>`)}
        </ol>`;
    }

    (window.EasyBin = window.EasyBin || {}).pieces = { Icon, Logo, BinRow, binIcon };
})();
