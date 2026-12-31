/* Phone layout ("Viewfinder"): full-screen camera, one shutter, the answer on a sheet. */
(function () {
    const { html, render, useState, useEffect, useLayoutEffect, useRef } = window.htmPreact;
    const HISTORY_KEY = 'easybin-next-history';
    const MAX_SIDE = 768;
    const LANGUAGE_NAMES = { en: 'English', de: 'Deutsch', it: 'Italiano', pt: 'Português' };
    const SURE_FROM = 0.6;

    // ---- history, kept on this device --------------------------------------
    function readHistory() {
        try {
            const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
            return Array.isArray(list) ? list.filter(e => e && Array.isArray(e.items) && e.items.length) : [];
        } catch (_) {
            return [];
        }
    }

    function writeHistory(list) {
        const kept = list.slice(0, window.AppConfig.MAX_HISTORY_ITEMS || 30);
        // A full storage drops the oldest entries instead of losing the new one.
        for (let n = kept.length; n >= 0; n--) {
            try {
                localStorage.setItem(HISTORY_KEY, JSON.stringify(kept.slice(0, n)));
                return kept.slice(0, n);
            } catch (_) { /* try with one fewer */ }
        }
        return [];
    }

    // ---- pictures ----------------------------------------------------------
    function shrink(source, width, height, max, quality) {
        const scale = Math.min(1, max / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', quality);
    }

    const loadImage = src => new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Unreadable picture'));
        image.src = src;
    });

    async function fromFile(file) {
        const url = URL.createObjectURL(file);
        try {
            const image = await loadImage(url);
            return shrink(image, image.naturalWidth, image.naturalHeight, MAX_SIDE, 0.8);
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    async function thumbnail(dataUrl) {
        try {
            const image = await loadImage(dataUrl);
            return shrink(image, image.naturalWidth, image.naturalHeight, 144, 0.6);
        } catch (_) {
            return '';
        }
    }

    // ---- icons (drawn for this app) ----------------------------------------
    const PATHS = {
        gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10.5 2h3l.5 2.6 1.7.7 2.2-1.5 2.1 2.1-1.5 2.2.7 1.7 2.8.7v3l-2.8.5-.7 1.7 1.5 2.2-2.1 2.1-2.2-1.5-1.7.7-.5 2.8h-3l-.5-2.8-1.7-.7-2.2 1.5-2.1-2.1 1.5-2.2-.7-1.7L2 13.5v-3l2.8-.5.7-1.7L4 6.1 6.100 4l2.2 1.5 1.7-.7z',
        history: 'M4 5v5h5M4.5 10a8 8 0 1 1-.4 4M12 7.5V12l3.5 2',
        photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
        torch: 'M7 3h10v4l-2 3v11H9V10L7 7zM7 7h10M12 12v3',
        x: 'M6 6l12 12M18 6L6 18',
        trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
        pin: 'M12 21s-6.500-6-6.500-11.500a6.500 6.500 0 0 1 13 0C18.500 15 12 21 12 21zM12 7.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
        camOff: 'M3 7h4l2-3h6l2 3h4v12H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM3 3l18 18',
        clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
        cloud: 'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.500 4.500 0 0 0 1 9zM3 3l18 18',
        hourglass: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9',
        warn: 'M12 3l10 18H2zM12 10v5M12 18h.01',
        share: 'M8 9H6v12h12V9h-2M12 15V3M8 6.500L12 2.500l4 4',
        addHome: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM12 8v8M8 12h8',
        check: 'M5 12.500l4.500 4.500L19 7',
        compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.500 8.500l-2 5-5 2 2-5z',
        link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1'
    };
    const Icon = ({ name }) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name]} /></svg>`;

    // A wheeled bin for household bins, an arrow into a container for drop-off points.
    const Glyph = ({ kind, unknown }) => unknown
        ? html`<svg class="glyph" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="4"/><path d="M17 19c0-9 14-9 14 0 0 5-7 5-7 11M24 36v1" fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round"/></svg>`
        : kind === 'drop'
            ? html`<svg class="glyph" viewBox="0 0 48 48" aria-hidden="true" fill="currentColor"><path d="M20 2h8v11h6L24 24 14 13h6zM6 22h7l3 6h16l3-6h7v24H6z"/></svg>`
            : html`<svg class="glyph" viewBox="0 0 48 48" aria-hidden="true" fill="currentColor"><path d="M6 9l5-4h26l5 4v4H6zM9 16h30l-4 26H13z"/><circle cx="15" cy="43" r="4"/><circle cx="33" cy="43" r="4"/></svg>`;

    // ---- modal sheet: the native dialog traps focus and handles Escape -----
    function Dialog({ title, closeLabel, onClose, children }) {
        const ref = useRef();
        // Before the next paint, so a quick Escape already finds it open.
        useLayoutEffect(() => {
            const dialog = ref.current;
            const opener = document.activeElement;
            dialog.showModal();
            return () => {
                if (dialog.open) dialog.close();
                if (opener && opener.isConnected) opener.focus();
            };
        }, []);
        // Close through our state at once: the dialog's own close event can arrive a frame late.
        return html`<dialog class="modal" ref=${ref} aria-label=${title} onClose=${onClose}
            onCancel=${e => { e.preventDefault(); onClose(); }}
            onClick=${e => e.target === ref.current && onClose()}>
            <div class="modal-body">
                <header><h2>${title}</h2><button type="button" class="iconbtn close" aria-label=${closeLabel} onClick=${onClose}><${Icon} name="x" /></button></header>
                ${children}
            </div>
        </dialog>`;
    }

    function App() {
        const { store, binFor, scan, countryAt, phoneStrings } = window.EasyBin;
        const config = window.AppConfig;
        const limit = window.DailyLimit;

        const [settings, setSettings] = useState(() => store.settings());
        const [camera, setCamera] = useState('starting'); // starting | live | denied | none | error
        const [phase, setPhase] = useState('live'); // live | scanning | answer | problem
        const [result, setResult] = useState(null); // {items, picture, key}
        const [index, setIndex] = useState(0);
        const [problem, setProblem] = useState(null); // {code, resetAt, picture}
        const [sheet, setSheet] = useState(null); // settings | history
        const [privacy, setPrivacy] = useState(false);
        const [history, setHistory] = useState(readHistory);
        const [online, setOnline] = useState(navigator.onLine !== false);
        const [torch, setTorch] = useState({ supported: false, on: false });
        const [geo, setGeo] = useState(null);
        const [confirmClear, setConfirmClear] = useState(false);
        const [installState, setInstallState] = useState(() => window.EasyBin.install.state());
        const [guide, setGuide] = useState(false); // the iOS install instructions
        const [copy, setCopy] = useState(null); // copied | copyFailed
        const [scanned, setScanned] = useState(false); // a scan has succeeded in this visit
        const [, setTick] = useState(0);

        const video = useRef();
        const stream = useRef(null);
        const cameraRequest = useRef(0);
        const picker = useRef();
        const card = useRef();
        const primary = useRef();
        const busy = useRef(false);
        const wasAway = useRef(false);

        const { language, region } = settings;
        const t = (key, values) => phoneStrings.translate(language, key, values);
        const used = limit.used();
        const left = Math.max(0, config.FREE_SCANS_PER_DAY - used);

        const update = changes => setSettings(store.save(changes));

        // ---- camera ----------------------------------------------------
        function stopCamera() {
            cameraRequest.current++;
            stream.current?.getTracks().forEach(track => track.stop());
            stream.current = null;
            setTorch({ supported: false, on: false });
        }

        async function startCamera() {
            stopCamera();
            const request = cameraRequest.current;
            if (!navigator.mediaDevices?.getUserMedia) return setCamera('none');
            setCamera('starting');
            try {
                const media = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } }
                });
                if (request !== cameraRequest.current) return media.getTracks().forEach(track => track.stop());
                stream.current = media;
                video.current.srcObject = media;
                await video.current.play().catch(() => {});
                const track = media.getVideoTracks()[0];
                track.addEventListener('ended', () => stream.current === media && setCamera('error'));
                setTorch({ supported: Boolean(track.getCapabilities?.().torch), on: false });
                setCamera('live');
            } catch (error) {
                if (request !== cameraRequest.current) return;
                const name = error?.name;
                setCamera(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied'
                    : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : 'error');
            }
        }

        async function toggleTorch() {
            const on = !torch.on;
            try {
                await stream.current.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] });
                setTorch({ supported: true, on });
            } catch (_) {
                setTorch({ supported: false, on: false });
            }
        }

        useEffect(() => {
            startCamera();
            const visibility = () => {
                if (document.hidden) return stopCamera();
                setTick(n => n + 1); // the day may have changed
                startCamera();
            };
            const network = () => setOnline(navigator.onLine !== false);
            document.addEventListener('visibilitychange', visibility);
            window.addEventListener('online', network);
            window.addEventListener('offline', network);
            return () => {
                stopCamera();
                document.removeEventListener('visibilitychange', visibility);
                window.removeEventListener('online', network);
                window.removeEventListener('offline', network);
            };
        }, []);

        useEffect(() => { document.documentElement.lang = language; }, [language]);

        useEffect(() => {
            const read = () => setInstallState(window.EasyBin.install.state());
            const unsubscribe = window.EasyBin.install.subscribe(read);
            read(); // the event may have come before this ran
            return unsubscribe;
        }, []);

        // ---- scanning --------------------------------------------------
        function fail(code, picture, resetAt = null) {
            setProblem({ code, picture, resetAt });
            setPhase('problem');
        }

        async function send(picture) {
            if (limit.reached(config.FREE_SCANS_PER_DAY)) return fail('limit', picture);
            if (navigator.onLine === false) return fail('offline', picture);
            setProblem(null);
            setResult({ picture, items: [] });
            setPhase('scanning');
            try {
                const answer = await scan(picture, { region, language, endpoint: config.SCAN_ENDPOINT, model: config.SCAN_MODEL });
                limit.record();
                const items = answer.items.map(({ bin, ...item }) => item);
                const known = items.filter(item => item.category !== 'unknown');
                if (known.length) {
                    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), thumb: await thumbnail(picture), items: known };
                    setHistory(writeHistory([entry, ...readHistory()]));
                    setScanned(true);
                }
                setResult({ picture, items });
                setIndex(0);
                setPhase('answer');
            } catch (error) {
                fail(error?.code || 'failed', picture, error?.resetAt);
            }
        }

        // One picture at a time, whatever is tapped twice.
        async function once(job) {
            if (busy.current) return;
            busy.current = true;
            try {
                await job();
            } finally {
                busy.current = false;
            }
        }

        const shoot = () => once(async () => {
            if (limit.reached(config.FREE_SCANS_PER_DAY)) return fail('limit', null);
            const view = video.current;
            if (!view.videoWidth) return;
            await send(shrink(view, view.videoWidth, view.videoHeight, MAX_SIDE, 0.8));
        });

        const choose = () => {
            if (limit.reached(config.FREE_SCANS_PER_DAY)) return fail('limit', null);
            picker.current.click();
        };

        const picked = event => {
            const file = event.target.files[0];
            event.target.value = '';
            if (!file) return;
            once(async () => {
                let picture;
                try {
                    picture = await fromFile(file);
                } catch (_) {
                    return fail('failed', null);
                }
                await send(picture);
            });
        };

        const back = () => {
            setResult(null);
            setProblem(null);
            setScanned(false);
            setPhase('live');
        };

        // Both in place before the card is painted, so a quick key press is not lost.
        useLayoutEffect(() => {
            if (phase === 'answer' || phase === 'problem') {
                wasAway.current = true;
                card.current?.focus();
            } else if (phase === 'live' && wasAway.current) {
                wasAway.current = false;
                primary.current?.focus();
            }
        }, [phase, result]);

        useLayoutEffect(() => {
            const key = event => {
                if (event.key === 'Escape' && !sheet && !privacy && !guide && (phase === 'answer' || phase === 'problem')) back();
            };
            document.addEventListener('keydown', key);
            return () => document.removeEventListener('keydown', key);
        }, [phase, sheet, privacy, guide]);

        // ---- history ---------------------------------------------------
        const open = entry => {
            setSheet(null);
            setScanned(false);
            setProblem(null);
            setResult({ picture: entry.thumb, items: entry.items });
            setIndex(0);
            setPhase('answer');
        };

        const remove = id => {
            setHistory(writeHistory(readHistory().filter(entry => entry.id !== id)));
            // The button that had focus is gone; stay inside the dialog.
            document.querySelector('.phone dialog .close')?.focus();
        };

        const clear = () => {
            if (!confirmClear) return setConfirmClear(true);
            setHistory(writeHistory([]));
            setConfirmClear(false);
            document.querySelector('.phone dialog .close')?.focus();
        };

        // ---- location: asked for only on tap, used only on this device ---
        const locate = () => {
            if (!navigator.geolocation) return setGeo({ key: 'geoFailed' });
            setGeo({ key: 'locating', pending: true });
            navigator.geolocation.getCurrentPosition(position => {
                const country = countryAt(position.coords.latitude, position.coords.longitude);
                if (!country) return setGeo({ key: 'geoUnsupported' });
                update({ region: country });
                setGeo({ key: 'located', region: country });
            }, error => setGeo({ key: error.code === 1 ? 'geoDenied' : 'geoFailed' }),
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
        };

        // ---- install ---------------------------------------------------
        const dismissHint = () => {
            update({ installHintDismissed: true });
            card.current?.focus(); // the button that had focus is gone
        };

        const install = () => {
            if (installState === 'prompt') return window.EasyBin.install.prompt();
            setCopy(null);
            setGuide(true);
        };

        const copyLink = () => Promise.resolve()
            .then(() => navigator.clipboard.writeText(location.href))
            .then(() => setCopy('copied'), () => setCopy('copyFailed'));

        const openSheet = name => {
            setGeo(null);
            setConfirmClear(false);
            setSheet(name);
        };

        // ---- pieces ----------------------------------------------------
        const name = item => item.name || t('unnamed');
        const cameraProblem = { denied: ['deniedTitle', 'deniedText'], none: ['noCamTitle', 'noCamText'], error: ['camErrorTitle', 'camErrorText'] }[camera];
        const hint = phase === 'scanning' ? t('scanning') : !left ? t('limitHint') : camera === 'starting' ? t('starting') : cameraProblem ? '' : t('hint');

        function answer() {
            const item = result.items[Math.min(index, result.items.length - 1)];
            const bin = binFor(item, region);
            const unknown = item.category === 'unknown';
            const binName = bin.name[language];
            const longest = Math.max(...binName.split(/\s+|(?<=-)/).map(word => word.length));
            const steps = bin.steps.map(step => step[language]);
            return html`<section class="card answer" role="dialog" aria-label=${t('answer')} tabindex="-1" ref=${card}>
                <div class="scroll">
                    <div class="binhead" style=${{ background: bin.color, color: bin.textColor }}>
                        <div class="lead">
                            <${Glyph} kind=${bin.kind} unknown=${unknown} />
                            ${!unknown && html`<span>${t(bin.kind === 'drop' ? 'takeTo' : 'goesIn')}</span>`}
                        </div>
                        <h2 class="binname" style=${{ '--chars': Math.max(longest, 8) }}>${binName}</h2>
                        <button type="button" class="iconbtn close" aria-label=${t('close')} onClick=${back}><${Icon} name="x" /></button>
                    </div>
                    <div class="info">
                        ${result.items.length > 1 && html`<div class="several">
                            <p>${t('items', { n: result.items.length })}</p>
                            <div role="group" aria-label=${t('items', { n: result.items.length })}>
                                ${result.items.map((other, i) => html`<button type="button" class="pill" aria-pressed=${i === index ? 'true' : 'false'} onClick=${() => setIndex(i)}>
                                    <i style=${{ background: binFor(other, region).color }}></i>${name(other)}</button>`)}
                            </div>
                        </div>`}
                        <p class="what">
                            <b>${unknown && !item.name ? t('unnamed') : name(item)}</b>
                            ${!unknown && html`<span class=${'sure' + (item.confidence < SURE_FROM ? ' low' : '')}>${t(item.confidence < SURE_FROM ? 'uncertain' : 'sure')}</span>`}
                        </p>
                        <ol class="steps">${steps.slice(0, 2).map(step => html`<li>${step}</li>`)}</ol>
                        ${item.tip && html`<p class="note"><b>${t('tip')}:</b> ${item.tip}</p>`}
                        ${steps.slice(2).map(step => html`<p class="note">${step}</p>`)}
                        ${bin.note && html`<p class="fine">${bin.note[language]}</p>`}
                    </div>
                </div>
                <footer>
                    ${scanned && installState && !settings.installHintDismissed && html`<div class="install-hint">
                        <p>${t('installText')}</p>
                        <button type="button" class="install-go" onClick=${() => { update({ installHintDismissed: true }); install(); }}>${t(installState === 'prompt' ? 'installNow' : 'installHow')}</button>
                        <button type="button" class="iconbtn" aria-label=${t('notNow')} onClick=${dismissHint}><${Icon} name="x" /></button>
                    </div>`}
                    <button type="button" class="primary" onClick=${back}>${t('scanAgain')}</button>
                </footer>
            </section>`;
        }

        function trouble() {
            const code = ['limit', 'offline', 'busy'].includes(problem.code) ? problem.code : 'failed';
            const icons = { limit: 'clock', offline: 'cloud', busy: 'hourglass', failed: 'warn' };
            const when = code === 'limit' && new Intl.DateTimeFormat(language, { weekday: 'long', hour: '2-digit', minute: '2-digit' })
                .format(new Date(Date.parse(problem.resetAt) || limit.resetsAt()));
            return html`<section class="card problem" role="alertdialog" aria-labelledby="problem-title" aria-describedby="problem-text" tabindex="-1" ref=${card} data-code=${code}>
                <div class="scroll">
                    <div class="info center">
                        <span class="badge"><${Icon} name=${icons[code]} /></span>
                        <h2 id="problem-title">${t(code + 'Title')}</h2>
                        <p id="problem-text">${t(code + 'Text', { when })}</p>
                        ${code !== 'limit' && html`<p class="fine">${t('notCounted')}</p>`}
                    </div>
                </div>
                <footer>
                    ${code !== 'limit' && problem.picture && html`<button type="button" class="primary" onClick=${() => once(() => send(problem.picture))}>${t('tryAgain')}</button>`}
                    <button type="button" class=${code === 'limit' ? 'primary' : 'secondary'} onClick=${back}>${t(code === 'limit' ? 'close' : 'newPicture')}</button>
                </footer>
            </section>`;
        }

        function settingsSheet() {
            const wide = window.matchMedia('(min-width: 900px) and (orientation: landscape)').matches;
            return html`<${Dialog} title=${t('settings')} closeLabel=${t('close')} onClose=${() => setSheet(null)}>
                <fieldset>
                    <legend>${t('language')}</legend>
                    <div class="choices">${store.LANGUAGES.map(code => html`<label class="choice" lang=${code}>
                        <input type="radio" name="language" value=${code} checked=${code === language} onChange=${() => update({ language: code })} />
                        <span>${LANGUAGE_NAMES[code]}</span></label>`)}</div>
                </fieldset>
                <fieldset>
                    <legend>${t('region')}</legend>
                    <div class="choices">${window.EasyBin.REGIONS.map(code => html`<label class="choice">
                        <input type="radio" name="region" value=${code} checked=${code === region} onChange=${() => { setGeo(null); update({ region: code }); }} />
                        <span>${t(code)}</span></label>`)}</div>
                    <p class="fine">${t('regionNote')}</p>
                    <button type="button" class="secondary locate" disabled=${geo?.pending} onClick=${locate}><${Icon} name="pin" />${t('locate')}</button>
                    <p class="status" role="status">${geo ? t(geo.key, { region: geo.region && t(geo.region) }) : ''}</p>
                    <p class="fine">${t('geoNote')}</p>
                </fieldset>
                <nav>
                    ${installState && html`<button type="button" class="row-link install-row" onClick=${install}><b>${t('installApp')}</b><small>${t('installText')}</small></button>`}
                    ${wide && html`<p class="note">${t('stationWide')}</p>`}
                    <a class="row-link" href="?mode=station"><b>${t('station')}</b><small>${t('stationText')}</small></a>
                    <a class="row-link" href="../"><b>${t('classic')}</b></a>
                    <button type="button" class="row-link" onClick=${() => setPrivacy(true)}><b>${t('privacy')}</b><small>${t('aiNote')}</small></button>
                </nav>
            </${Dialog}>`;
        }

        function historySheet() {
            const all = history.flatMap(entry => entry.items).map(item => ({ item, bin: binFor(item, region) }));
            const perBin = new Map();
            for (const { bin } of all) perBin.set(bin.id, { bin, count: (perBin.get(bin.id)?.count || 0) + 1 });
            const diverted = all.filter(({ bin }) => !/-(residual|trash|unknown)$/.test(bin.id)).length;
            const special = all.filter(({ bin }) => /-(battery|electronics|hazardous)$/.test(bin.id)).length;
            const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
            return html`<${Dialog} title=${t('history')} closeLabel=${t('close')} onClose=${() => setSheet(null)}>
                ${!history.length ? html`<p class="empty">${t('emptyHistory')}</p>` : html`
                    <section class="impact" aria-labelledby="impact-title">
                        <h3 id="impact-title">${t('impact')}</h3>
                        <dl>
                            <div><dt>${t('sorted')}</dt><dd data-stat="sorted">${all.length}</dd></div>
                            <div><dt>${t('diverted')}</dt><dd data-stat="diverted">${diverted}</dd></div>
                            <div><dt>${t('special')}</dt><dd data-stat="special">${special}</dd></div>
                        </dl>
                        <ul class="bars">${[...perBin.values()].sort((a, b) => b.count - a.count).map(({ bin, count }) => html`<li>
                            <span>${bin.name[language]}</span><b>${count}</b>
                            <i aria-hidden="true"><i style=${{ width: `${100 * count / all.length}%`, background: bin.color }}></i></i></li>`)}</ul>
                        <p class="fine">${t('impactNote')}</p>
                    </section>
                    <ul class="entries">${history.map(entry => {
                        const bin = binFor(entry.items[0], region);
                        const title = entry.items.map(name).join(', ');
                        return html`<li key=${entry.id}>
                            <button type="button" class="entry" onClick=${() => open(entry)}>
                                <span class="thumb" style=${{ borderColor: bin.color }}>${entry.thumb && html`<img src=${entry.thumb} alt="" />`}</span>
                                <span><b>${title}</b><small>${bin.name[language]} · ${date.format(entry.at)}</small></span>
                            </button>
                            <button type="button" class="iconbtn" aria-label=${t('delete', { name: title })} onClick=${() => remove(entry.id)}><${Icon} name="trash" /></button>
                        </li>`;
                    })}</ul>
                    <button type="button" class="secondary danger" onClick=${clear}>${t(confirmClear ? 'clearConfirm' : 'clearAll')}</button>`}
            </${Dialog}>`;
        }

        function installGuide() {
            const steps = installState === 'ios-inapp'
                ? [['compass', 'inappMenu'], ['link', 'inappCopy']]
                : [['share', installState === 'ios-browser' ? 'iosBrowserShare' : 'iosShare'], ['addHome', 'iosAdd'], ['check', 'iosConfirm']];
            return html`<${Dialog} title=${t('installApp')} closeLabel=${t('close')} onClose=${() => setGuide(false)}>
                ${installState === 'ios-inapp' && html`<p>${t('inappIntro')}</p>`}
                <ol class="howto">${steps.map(([icon, key]) => html`<li><span aria-hidden="true"><${Icon} name=${icon} /></span><p>${t(key)}</p></li>`)}</ol>
                ${installState === 'ios-browser' && html`<p class="note">${t('iosMissing')}</p>`}
                ${installState === 'ios-inapp' && html`<button type="button" class="secondary" onClick=${copyLink}><${Icon} name="link" />${t('copyLink')}</button>
                    <p class="status" role="status">${copy ? t(copy) : ''}</p>
                    ${copy === 'copyFailed' && html`<p class="address">${location.href}</p>`}`}
            </${Dialog}>`;
        }

        const resting = phase === 'live' || phase === 'scanning';
        return html`<main class="phone" data-phase=${phase} data-camera=${camera}>
            <h1 class="sr">EasyBin</h1>
            <div class="view">
                <video ref=${video} playsinline muted autoplay aria-hidden="true"></video>
                ${result?.picture && phase !== 'live' && html`<img class="freeze" src=${result.picture} alt="" />`}
                ${resting && (camera === 'live' || phase === 'scanning') && html`<div class="reticle" aria-hidden="true"></div>`}
                ${phase === 'scanning' && html`<div class="sweep" aria-hidden="true"></div>`}
            </div>

            <header class="top">
                <button type="button" class="chip settings" aria-haspopup="dialog" onClick=${() => openSheet('settings')}
                    aria-label=${t('openSettings', { region: t(region), language: LANGUAGE_NAMES[language] })}>
                    <${Icon} name="gear" /><span>${t(region)} · ${language.toUpperCase()}</span></button>
                <span class="spacer"></span>
                ${torch.supported && resting && html`<button type="button" class="chip round torch" aria-pressed=${torch.on ? 'true' : 'false'} aria-label=${t(torch.on ? 'torchOff' : 'torchOn')} onClick=${toggleTorch}><${Icon} name="torch" /></button>`}
                <span class=${'chip quota' + (left ? '' : ' warn')} title=${t('leftLong', { n: left })}><span aria-hidden="true">${t('left', { n: left })}</span><span class="sr">${t('leftLong', { n: left })}</span></span>
            </header>
            ${!online && html`<p class="banner" role="status">${t('offlineBanner')}</p>`}

            ${cameraProblem && phase === 'live' && html`<section class="nocam" aria-labelledby="nocam-title">
                <span class="badge"><${Icon} name="camOff" /></span>
                <h2 id="nocam-title">${t(cameraProblem[0])}</h2>
                <p>${t(cameraProblem[1])}</p>
                <button type="button" class="primary" ref=${primary} onClick=${choose}>${t('choosePhoto')}</button>
                ${camera !== 'none' && html`<button type="button" class="secondary" onClick=${startCamera}>${t('retryCamera')}</button>`}
            </section>`}

            ${resting && html`<div class=${'bottom' + (cameraProblem ? ' plain' : '')}>
                <p class="hint">${hint}</p>
                <div class="controls">
                    <button type="button" class="side" aria-haspopup="dialog" onClick=${() => openSheet('history')}><${Icon} name="history" /><span>${t('history')}</span></button>
                    ${!cameraProblem ? html`
                        <button type="button" class=${'shutter' + (left ? '' : ' locked')} ref=${primary} aria-label=${t('shutter')}
                            disabled=${phase === 'scanning' || camera !== 'live'} onClick=${shoot}><span></span></button>
                        <button type="button" class="side" disabled=${phase === 'scanning'} onClick=${choose}><${Icon} name="photo" /><span>${t('photo')}</span></button>`
                    : html`<span></span><span></span>`}
                </div>
                <button type="button" class="privacy-link" aria-haspopup="dialog" onClick=${() => setPrivacy(true)}>${t('aiNote')} · <u>${t('privacy')}</u></button>
            </div>`}

            ${phase === 'answer' && answer()}
            ${phase === 'problem' && trouble()}

            <input ref=${picker} class="picker" type="file" accept="image/*" hidden onChange=${picked} />
            <p class="sr" role="status" aria-live="polite">${phase === 'scanning' ? t('scanning') : ''}</p>

            ${sheet === 'settings' && settingsSheet()}
            ${sheet === 'history' && historySheet()}
            ${guide && installState && installGuide()}
            ${privacy && html`<${Dialog} title=${t('privacy')} closeLabel=${t('close')} onClose=${() => setPrivacy(false)}>
                <p>${t('privacyText1')}</p><p>${t('privacyText2')}</p><p>${t('privacyText3')}</p>
            </${Dialog}>`}
        </main>`;
    }

    const EasyBin = (window.EasyBin = window.EasyBin || {});
    (EasyBin.layouts ||= {}).phone = root => render(html`<${App} />`, root);
})();
