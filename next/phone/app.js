/* Phone layout ("Viewfinder"): full-screen camera, one shutter, the answer on a sheet. */
(function () {
    const { html, render, useState, useEffect, useLayoutEffect, useRef } = window.htmPreact;
    const BAR_COLORS = { phone: '#0b0d0f', light: '#f6f7f5', dark: '#101315' };
    const MAX_SIDE = 768;
    const SURE_FROM = 0.8;
    const MAPPED = ['us', 'de', 'it', 'br']; // countries core/geo.js has borders for
    const VOICE_LANGUAGE = { pt: 'pt-BR' }; // our Portuguese is Brazilian
    const isKnown = item => item.category !== 'unknown';
    // What a user can call an item instead; 'deposit' only where bottles go back to the shop.
    const CORRECTIONS = ['plastic', 'wrapper', 'deposit', 'glass', 'metal', 'carton', 'paper', 'cardboard', 'organic', 'battery',
        'electronics', 'hazardous', 'textile', 'residual', 'other'];
    const DAY_MS = 86400000;

    const SEARCH_FILES = ['search/items.js', 'search/search.js', 'phone/search.js'];

    // The dialog "My bins" is fetched after the start, so the camera does not wait for it.
    const here = document.currentScript.src;
    let fetching = null;
    function loadMyBins() {
        if (window.EasyBin.MyBins) return Promise.resolve();
        return fetching ||= new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = new URL('mybins.js', here);
            script.onload = resolve;
            script.onerror = () => {
                fetching = null; // try again next time
                script.remove();
                reject(new Error('mybins.js could not be loaded'));
            };
            document.head.append(script);
        });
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
            return shrink(image, image.naturalWidth, image.naturalHeight, 240, 0.6);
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
        search: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L20.500 20.500',
        share: 'M8 9H6v12h12V9h-2M12 15V3M8 6.500L12 2.500l4 4',
        addHome: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM12 8v8M8 12h8',
        sound: 'M4 9.500v5h3.500L12 19V5L7.500 9.500zM15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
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

    // An answer can take half a minute, so the text changes to show that it is still working.
    function Patience({ t }) {
        const [stage, setStage] = useState(0);
        useEffect(() => {
            const timers = [8000, 18000].map((ms, i) => setTimeout(() => setStage(i + 1), ms));
            return () => timers.forEach(clearTimeout);
        }, []);
        return html`<p>${t(['wait1', 'wait2', 'wait3'][stage])}</p>`;
    }

    // ---- modal sheet: the native dialog traps focus and handles Escape -----
    function Dialog({ title, closeLabel, onClose, look = '', children }) {
        const ref = useRef();
        const gone = useRef(false);
        // Before the next paint, so a quick Escape already finds it open.
        useLayoutEffect(() => {
            const dialog = ref.current;
            const opener = document.activeElement;
            dialog.showModal();
            return () => {
                gone.current = true; // its close event comes later and is not the user's
                if (dialog.open) dialog.close();
                if (opener && opener.isConnected) opener.focus();
            };
        }, []);
        // Close through our state at once: the dialog's own close event can arrive a frame late.
        return html`<dialog class=${`modal ${look}`} ref=${ref} aria-label=${title} onClose=${() => gone.current || onClose()}
            onCancel=${e => { e.preventDefault(); onClose(); }}
            onClick=${e => e.target === ref.current && onClose()}>
            <div class="modal-body">
                <header><h2>${title}</h2><button type="button" class="iconbtn close" aria-label=${closeLabel} onClick=${onClose}><${Icon} name="x" /></button></header>
                ${children}
            </div>
        </dialog>`;
    }

    function App() {
        const { store, binFor, packs, scan, i18n, mode, history: log, figures, pieces, binsFor, share, dirtCheck } = window.EasyBin;
        const config = window.AppConfig;
        const limit = window.DailyLimit;

        const [settings, setSettings] = useState(() => store.settings());
        const [view, setView] = useState(mode.current); // phone | desktop
        const [camera, setCamera] = useState('starting'); // starting | live | denied | none | error
        const [phase, setPhase] = useState('live'); // live | scanning | answer | problem
        const [result, setResult] = useState(null); // {items, picture, id, region: the country of a kept answer, counted: where it was counted}
        const [index, setIndex] = useState(0);
        const [picking, setPicking] = useState(false); // the user says what the item is
        const [sent, setSent] = useState(null); // what became of sharing
        const [problem, setProblem] = useState(null); // {code, resetAt, picture}
        const [sheet, setSheet] = useState(null); // settings | history | search | reminders
        const [privacy, setPrivacy] = useState(false);
        const [history, setHistory] = useState(log.read);
        const [online, setOnline] = useState(navigator.onLine !== false);
        const [mirrored, setMirrored] = useState(false);
        const [torch, setTorch] = useState({ supported: false, on: false });
        const [geo, setGeo] = useState(null);
        const [loadFailed, setLoadFailed] = useState(false); // the files of a language or country
        const [mine, setMine] = useState(null); // {region, category} while "My bins" is open
        const [top, setTop] = useState(null); // the country that leads the list while the settings are open
        const [filter, setFilter] = useState(''); // what is typed above that list
        const [confirmClear, setConfirmClear] = useState(false);
        const [installState, setInstallState] = useState(() => window.EasyBin.install.state());
        const [upgrade, setUpgrade] = useState(null); // {key, state} while its dialog is open
        const [guide, setGuide] = useState(false); // the iOS install instructions
        const [copy, setCopy] = useState(null); // copied | copyFailed
        const [scanned, setScanned] = useState(false); // a scan has succeeded in this visit
        const [, setTick] = useState(0);
        // On the first start the time zone may know better than the browser's language. It only asks.
        const [suggestion, setSuggestion] = useState(() => {
            if (store.chosen('region')) return null;
            const device = window.EasyBin.suggestFromDevice()?.code.toLowerCase();
            if (!device && store.unsure()) return { ask: true }; // neither the language nor the time zone tells
            const code = device || settings.region;
            const pack = store.packFor(code);
            if (pack?.part) return { code: pack.id, known: true, part: true }; // asked even when it was guessed
            return code === settings.region ? null : { code, known: Boolean(pack) };
        });
        // Its own switch stays on: it is only asked to speak by a tap on the speaker or by the setting.
        const [voice] = useState(() => {
            const voice = window.EasyBin.createVoice();
            voice.setEnabled(true);
            return voice;
        });

        const video = useRef();
        const stream = useRef(null);
        const cameraRequest = useRef(0);
        const picker = useRef();
        const card = useRef();
        const primary = useRef();
        const busy = useRef(null); // the job that is running
        const wasAway = useRef(false);

        const desktop = view === 'desktop';
        const { language, region } = settings;
        // A kept answer stays with the country it was given for.
        const shownRegion = result?.region || region;
        const t = (key, values) => i18n.t(`phone.${key}`, values, language);
        const country = code => i18n.countryName(code, language);
        const unlimited = Boolean(window.Upgrade.activeKey());
        const limitReached = () => !unlimited && limit.reached(config.FREE_SCANS_PER_DAY);
        // The service may have had enough before our own count says so.
        const capped = settings.cappedUntil > Date.now();
        const left = unlimited ? Infinity : capped ? 0 : Math.max(0, config.FREE_SCANS_PER_DAY - limit.used());

        // The chosen country first, but not while choosing: the list must not move under the arrow keys.
        const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
        const wanted = plain(filter.trim());
        const countries = packs.ids().sort((a, b) => (b === top) - (a === top) || country(a).localeCompare(country(b), language))
            .filter(code => [country(code), i18n.countryName(code, 'en')].some(name => plain(name).includes(wanted)));
        // How far the rules of this country can be trusted.
        const trust = `${i18n.t(`rules.level_${packs.about(region).level}`, {}, language)} ${i18n.t('rules.checked', {
            date: new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(packs.about(region).checked))
        }, language)}`;

        const name = item => item.name || t('unnamed');

        const update = changes => setSettings(store.save(changes));

        /** Another language or country: its files first, so the screen never shows half of it. */
        async function choose(changes) {
            const next = { ...settings, ...changes };
            try {
                await packs.load(next.region, [next.language]);
                if (!await i18n.load(next.language)) throw new Error(`No words for ${next.language}`);
            } catch (error) {
                console.warn(error.message);
                setLoadFailed(true);
                return false;
            }
            setLoadFailed(false);
            if (changes.region) setSuggestion(null);
            update(changes);
            return true;
        }

        // ---- camera ----------------------------------------------------
        function stopCamera() {
            cameraRequest.current++;
            stream.current?.getTracks().forEach(track => track.stop());
            stream.current = null;
            setTorch({ supported: false, on: false });
        }

        async function startCamera() {
            stopCamera();
            // People hold the item up to a desktop's webcam, and point a phone at it.
            const facing = desktop ? 'user' : 'environment';
            const request = cameraRequest.current;
            if (!navigator.mediaDevices?.getUserMedia) return setCamera('none');
            setCamera('starting');
            try {
                const media = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } }
                });
                if (request !== cameraRequest.current) return media.getTracks().forEach(track => track.stop());
                stream.current = media;
                video.current.srcObject = media;
                await video.current.play().catch(() => {});
                const track = media.getVideoTracks()[0];
                track.addEventListener('ended', () => stream.current === media && setCamera('error'));
                // Like a mirror, where the camera looks at the person.
                setMirrored((track.getSettings?.().facingMode || facing) === 'user');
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
                if (document.hidden) {
                    voice.stop();
                    return stopCamera();
                }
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

        useEffect(() => { loadMyBins().catch(() => {}); }, []);

        // The history shows each answer with the rules of its own country.
        useEffect(() => {
            if (sheet !== 'history') return;
            const others = new Set(history.map(entry => entry.region).filter(id => id && id !== region));
            if (others.size) Promise.allSettled([...others].map(id => packs.load(id, [language]))).then(() => setTick(n => n + 1));
        }, [sheet, language]);

        useEffect(() => { voice.waitForVoices().then(() => setTick(n => n + 1)); }, []);

        useEffect(() => { i18n.apply(document.documentElement, language); }, [language]);

        // The window may change size; the answer and the camera stay.
        useEffect(() => mode.watch(() => setView(mode.current())), []);

        useEffect(() => {
            document.documentElement.dataset.mode = view;
            const dark = window.matchMedia('(prefers-color-scheme: dark)');
            const paint = () => {
                document.querySelector('meta[name="theme-color"]').content = BAR_COLORS[!desktop ? 'phone' : dark.matches ? 'dark' : 'light'];
            };
            paint();
            dark.addEventListener('change', paint);
            return () => dark.removeEventListener('change', paint);
        }, [view]);

        // What the old app has kept comes along.
        useEffect(() => {
            figures.backfill(log.read(), region);
            log.importOld(thumbnail).then(list => list && setHistory(list));
        }, []);

        useEffect(() => {
            const read = () => setInstallState(window.EasyBin.install.state());
            const unsubscribe = window.EasyBin.install.subscribe(read);
            read(); // the event may have come before this ran
            return unsubscribe;
        }, []);

        // ---- scanning --------------------------------------------------
        function fail(code, picture, resetAt = null, mirror = false) {
            setProblem({ code, picture, resetAt, mirror });
            setPhase('problem');
        }

        async function send(picture, mirror = false) {
            if (limitReached()) return fail('limit', picture, null, mirror);
            if (navigator.onLine === false) return fail('offline', picture, null, mirror);
            setProblem(null);
            setResult({ picture, mirror, items: [] });
            setPhase('scanning');
            const turn = busy.current;
            const cancelled = () => busy.current !== turn;
            try {
                const answer = await scan(picture, { region, language, endpoint: config.SCAN_ENDPOINT, model: config.SCAN_MODEL, licenseKey: window.Upgrade.activeKey() || undefined });
                limit.record(); // the service has answered, so a cancelled scan counts too
                if (settings.cappedUntil) update({ cappedUntil: undefined });
                // Dangerous things first, as at the station and in the history: a battery must not hide behind a milk carton.
                const risky = ({ bin, ...item }) => isDangerous(item, bin, { region });
                const items = [...answer.items].sort((a, b) => risky(b) - risky(a)).map(({ bin, ...item }) => item);
                const known = items.filter(isKnown);
                let entry = null;
                const thumb = known.length ? await thumbnail(picture) : '';
                if (cancelled()) return setTick(n => n + 1);
                if (known.length) {
                    entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), region, thumb, items: known };
                    setHistory(log.add(entry));
                    figures.record(known, region);
                    setScanned(true);
                }
                setResult({ picture, mirror, items, id: entry?.id, counted: region });
                setIndex(0);
                setPhase('answer');
            } catch (error) {
                if (error?.code === 'limit') {
                    const reset = Date.parse(error.resetAt) || Date.parse(limit.resetsAt());
                    update({ cappedUntil: Math.min(reset, Date.now() + DAY_MS) });
                }
                if (!cancelled()) fail(error?.code || 'failed', picture, error?.resetAt, mirror);
            }
        }

        // One picture at a time, whatever is tapped twice.
        async function once(job) {
            if (busy.current) return;
            const turn = busy.current = {};
            try {
                await job();
            } finally {
                if (busy.current === turn) busy.current = null;
            }
        }

        // The request itself goes on; its answer is dropped.
        const cancel = () => {
            busy.current = null;
            wasAway.current = true; // the focus goes back to the shutter
            back();
        };

        const shoot = () => once(async () => {
            if (settings.voice) voice.unlock();
            if (limitReached()) return fail('limit', null);
            const live = video.current;
            if (!live.videoWidth) return;
            await send(shrink(live, live.videoWidth, live.videoHeight, MAX_SIDE, 0.8), mirrored);
        });

        const choosePhoto = () => {
            if (settings.voice) voice.unlock();
            if (limitReached()) return fail('limit', null);
            picker.current.click();
        };

        const picked = event => {
            const file = event.target.files[0];
            event.target.value = '';
            if (file) sendFile(file);
        };

        function sendFile(file) {
            if (limitReached()) return fail('limit', null);
            once(async () => {
                let picture;
                try {
                    picture = await fromFile(file);
                } catch (_) {
                    return fail('unreadable', null);
                }
                await send(picture);
            });
        }

        const back = () => {
            setResult(null);
            setProblem(null);
            setScanned(false);
            setPhase('live');
        };

        useEffect(() => {
            setPicking(false);
            setSent(null);
        }, [index, result?.id, phase]);

        useEffect(() => {
            if (picking) document.querySelector('.phone .picking').scrollIntoView({ block: 'start' });
        }, [picking]);

        // Both in place before the card is painted, so a quick key press is not lost.
        useLayoutEffect(() => {
            if (phase === 'answer' || phase === 'problem') {
                wasAway.current = true;
                card.current?.focus({ preventScroll: true });
            } else if (phase === 'live' && wasAway.current) {
                wasAway.current = false;
                primary.current?.focus();
            }
        }, [phase, result?.picture]);

        useLayoutEffect(() => {
            const dialog = sheet || privacy || guide || upgrade || mine;
            const key = event => {
                if (dialog) return;
                // With Ctrl or Cmd: a single character alone could be typed or spoken by accident.
                if (event.key === 'k' && (event.ctrlKey || event.metaKey) && desktop && phase !== 'scanning') {
                    event.preventDefault();
                    return openSheet('search');
                }
                if (event.key === 'Escape' && (phase === 'answer' || phase === 'problem')) back();
                if (event.key === 'Escape' && phase === 'scanning') cancel();
                if (!desktop || (event.key !== ' ' && event.key !== 'Enter') || event.repeat) return;
                if (phase !== 'live' || camera !== 'live' || event.target.closest?.('button, a, input')) return;
                event.preventDefault();
                shoot();
            };
            // A picture can also be pasted or dropped on the page.
            const take = (event, data) => {
                const file = data?.files[0];
                if (!file) return;
                event.preventDefault();
                if (!dialog && phase !== 'scanning') sendFile(file);
            };
            const paste = event => take(event, event.clipboardData);
            const drop = event => take(event, event.dataTransfer);
            const over = event => event.dataTransfer?.types.includes('Files') && event.preventDefault();
            const events = { keydown: key, paste, drop, dragover: over };
            for (const [name, listener] of Object.entries(events)) document.addEventListener(name, listener);
            return () => {
                for (const [name, listener] of Object.entries(events)) document.removeEventListener(name, listener);
            };
        });

        // ---- history ---------------------------------------------------
        const regionOf = entry => entry.region || region;

        // Null when the rules of that country could not be read.
        const keptBin = (item, entry) => {
            try {
                return binFor(item, regionOf(entry));
            } catch (_) {
                return null;
            }
        };

        /** Whether this must be kept out of the household bins. */
        const isDangerous = (item, bin, entry) => packs.DANGEROUS.includes(item.category)
            || Boolean(bin) && (bin.ask ? bin.kind === 'drop' : packs.DANGEROUS.some(category => keptBin({ category }, entry).id === bin.id));

        /** Each thing of an entry with its own bin, dangerous ones first. */
        const thingsOf = entry => entry.items.map((item, place) => {
            const bin = keptBin(item, entry);
            return { item, place, bin, danger: isDangerous(item, bin, entry) };
        }).sort((a, b) => b.danger - a.danger);

        const open = async (entry, place) => {
            try {
                await packs.load(regionOf(entry), [language]);
            } catch (_) {
                return setLoadFailed(true);
            }
            setSheet(null);
            setScanned(false);
            setProblem(null);
            setResult({ picture: entry.thumb, small: true, items: entry.items, id: entry.id, region: entry.region, counted: regionOf(entry) });
            setIndex(place);
            setPhase('answer');
        };

        // An item found by name: nothing is counted or kept, it was only looked up.
        const showItem = item => {
            setSheet(null);
            setScanned(false);
            setProblem(null);
            setResult({ items: [item], typed: true });
            setIndex(0);
            setPhase('answer');
        };

        const remove = id => {
            setHistory(log.remove(id));
            // The button that had focus is gone; stay inside the dialog.
            document.querySelector('.phone dialog .close')?.focus();
        };

        const clear = () => {
            if (!confirmClear) return setConfirmClear(true);
            setHistory(log.clear());
            setConfirmClear(false);
            document.querySelector('.phone dialog .close')?.focus();
        };

        // "Only if it is completely empty" makes no sense where even the empty one is hazardous waste.
        const isConditional = (item, bin) => Boolean(item.careful && item.note) && bin.id !== binFor({ category: 'hazardous' }, shownRegion).id;

        // ---- voice: a warning first, then the bin, then what to do ------
        function spokenAnswer() {
            const item = result.items[Math.min(index, result.items.length - 1)];
            const bin = binFor(item, shownRegion);
            const dirt = dirtCheck(item, shownRegion);
            const steps = bin.steps.map(step => step[language]);
            const danger = packs.DANGEROUS.includes(item.category);
            const unknown = item.category === 'unknown';
            return [
                unknown ? '' : name(item),
                danger && steps.shift(),
                `${unknown || bin.ask ? '' : `${t(bin.kind === 'drop' ? 'takeTo' : 'goesIn')}: `}${bin.name[language]}`,
                isConditional(item, bin) && item.note,
                dirt ? dirt.question[language] : steps[0]
            ].filter(Boolean).map(text => (/[.!?:]$/.test(text) ? text : `${text}.`)).join(' ');
        }
        const canSpeak = voice.available(VOICE_LANGUAGE[language] || language);
        const say = text => voice.speak(text, VOICE_LANGUAGE[language] || language);
        const spoken = phase === 'answer' ? spokenAnswer() : '';
        useEffect(() => {
            voice.stop();
            if (spoken && settings.voice) say(spoken);
        }, [spoken]);

        // ---- the user's own verdict: it stays on this device -----------
        function change(item) {
            const before = result.items[index];
            setResult({ ...result, items: result.items.map((other, i) => (i === index ? item : other)) });
            // The history has only the known items.
            const place = result.items.filter(isKnown).indexOf(before);
            if (result.id) setHistory(log.replaceItem(result.id, place, item));
            setPicking(false);
            card.current?.focus({ preventScroll: true }); // the button that had focus is gone
        }

        const confirmItem = item => {
            window.Impact.recordFeedback(true);
            change({ ...item, rated: 'yes' });
        };

        const correctItem = (item, choice) => {
            window.Impact.recordFeedback(false);
            if (choice === 'other') return change({ ...item, rated: 'no' });
            const deposit = choice === 'deposit';
            // A spray can or cleaner stays one when its material is corrected: still ask whether it is empty.
            const mayHoldDanger = item.kind === 'cleaner' || item.kind === 'aerosol';
            const right = {
                ...item, name: t('cat_' + choice), category: deposit ? 'plastic' : choice, deposit, itemId: undefined,
                kind: mayHoldDanger ? item.kind : '', contaminated: false, dirty: mayHoldDanger ? item.dirty : false,
                confidence: 1, why: '', rated: 'corrected'
            };
            figures.correct(item, right, result.counted || region);
            change(right);
        };

        const answerDirt = (item, dirty) => {
            const after = { ...item, dirty };
            if (!result.typed) figures.correct(item, after, result.counted || region);
            change(after);
        };

        const shareItem = async (item, bin) => {
            const text = `${name(item)} → ${bin.name[language]} (${country(shownRegion)}).`;
            setSent({ state: await share.send(text), text });
        };

        // ---- location: asked for only on tap, used only on this device ---
        const locate = () => {
            if (!navigator.geolocation) return setGeo({ key: 'geoFailed' });
            setLoadFailed(false);
            setGeo({ key: 'locating', pending: true });
            navigator.geolocation.getCurrentPosition(async position => {
                // Outside the borders we know, the time zone can still name the country.
                const zone = window.EasyBin.suggestFromDevice()?.code.toLowerCase();
                let found;
                try {
                    found = await window.EasyBin.countryAt(position.coords.latitude, position.coords.longitude);
                } catch (_) { // the borders are a file of their own
                    setLoadFailed(true);
                    return setGeo(null);
                }
                if (!found && !MAPPED.includes(zone)) {
                    const pack = store.packFor(zone);
                    if (pack?.part) return setGeo({ part: pack.id });
                    found = pack?.id;
                }
                if (!found) return setGeo({ key: 'geoUnsupported' });
                if (!await choose({ region: found })) return setGeo(null);
                setGeo({ key: 'located', region: found });
            }, error => setGeo({ key: error.code === 1 ? 'geoDenied' : 'geoFailed' }),
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
        };

        const pickView = code => {
            mode.select(code);
            setSettings(store.settings());
            setView(mode.current());
        };

        // ---- subscription: only once there is something to buy ----------
        const openUpgrade = () => setUpgrade({ key: window.Upgrade.licenseKey() || '', state: '' });

        async function activate(event) {
            event.preventDefault();
            const key = upgrade.key.trim();
            if (!key) return;
            setUpgrade({ key, state: 'checking' });
            const state = await window.Upgrade.activate(key);
            setUpgrade(open => open && { ...open, state });
        }

        const deactivate = () => {
            window.Upgrade.remove();
            setUpgrade({ key: '', state: '' });
        };

        // ---- install ---------------------------------------------------
        const dismissHint = () => {
            update({ installHintDismissed: true });
            card.current?.focus({ preventScroll: true }); // the button that had focus is gone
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
            const show = failed => {
                setGeo(null);
                setLoadFailed(failed);
                setConfirmClear(false);
                setTop(region);
                setFilter('');
                setSheet(name);
            };
            // The item list is large, so it is read the first time someone searches.
            if (name !== 'search' || (window.EasyBin.ItemSearch && window.EasyBin.hasSearchNames(language))) return show(false);
            window.EasyBin.load(SEARCH_FILES)
                // Without the names of this language the search still works in English.
                .then(() => window.EasyBin.loadSearchNames(language).catch(() => {}))
                .then(() => show(false), () => show(true));
        };

        const openMine = (of, category) => loadMyBins().then(() => {
            setLoadFailed(false);
            setMine({ region: of, category });
        }, () => setLoadFailed(true));

        /** Whether the bin of this answer is the user's own choice. */
        const isOwn = (item, bin, id) => !bin.ask && `${id}-${packs.overrides(id)[item.category]}` === bin.id;

        // ---- pieces ----------------------------------------------------
        const cameraProblem = { denied: ['deniedTitle', 'deniedText'], none: ['noCamTitle', 'noCamText'], error: ['camErrorTitle', 'camErrorText'] }[camera];
        const hint = phase === 'scanning' ? t('scanning') : !left ? t('limitHint') : camera === 'starting' ? t('starting') : cameraProblem ? '' : t('hint');

        function answer() {
            const item = result.items[Math.min(index, result.items.length - 1)];
            const bin = binFor(item, shownRegion);
            const unknown = item.category === 'unknown';
            const own = !unknown && isOwn(item, bin, shownRegion);
            const printed = Object.entries(bin.printed || {}).filter(([code]) => code !== language);
            const source = packs.sourceFor(item, shownRegion);
            const dirt = dirtCheck(item, shownRegion); // asked first, because the bin depends on it
            const binName = bin.name[language];
            const longest = Math.max(...binName.split(/\s+|(?<=-)/).map(word => word.length));
            const steps = bin.steps.map(step => step[language]);
            return html`<section class="card answer" role="dialog" aria-label=${t('answer')} aria-describedby="answer-lead answer-bin answer-item" tabindex="-1" ref=${card}>
                <div class="scroll">
                    <div class="binhead" style=${{ background: bin.color, color: bin.textColor }}>
                        <div class="lead" id="answer-lead">
                            <${Glyph} kind=${bin.kind} unknown=${unknown || bin.ask} />
                            ${!unknown && !bin.ask && html`<span>${t(bin.kind === 'drop' ? 'takeTo' : 'goesIn')}</span>`}
                        </div>
                        <h2 class="binname" id="answer-bin" aria-live="polite" aria-atomic="true" style=${{ '--chars': Math.max(longest, 8) }}>${binName}</h2>
                        ${printed.length > 0 && html`<p class="printed">${t('printed', { name: '' })}${printed.map(([code, text], i) => html`${i ? ' / ' : ''}<bdi lang=${code}>${text}</bdi>`)}</p>`}
                        ${canSpeak && html`<button type="button" class="iconbtn speak" aria-label=${t('readAloud')} onClick=${() => (voice.isSpeaking() ? voice.stop() : say(spoken))}><${Icon} name="sound" /></button>`}
                        <button type="button" class="iconbtn close" aria-label=${t('close')} onClick=${back}><${Icon} name="x" /></button>
                    </div>
                    <div class="info">
                        ${result.items.length > 1 && html`<div class="several">
                            <p>${t('items', { n: result.items.length })}</p>
                            <div role="group" aria-label=${t('items', { n: result.items.length })}>
                                ${result.items.map((other, i) => html`<button type="button" class="pill" aria-pressed=${i === index ? 'true' : 'false'} onClick=${() => setIndex(i)}>
                                    <i style=${{ background: binFor(other, shownRegion).color }}></i>${name(other)}</button>`)}
                            </div>
                        </div>`}
                        <p class="what" id="answer-item">
                            <b>${unknown && !item.name ? t('unnamed') : name(item)}</b>
                            ${!unknown && !item.typed && item.rated !== 'corrected' && html`<span class=${'sure' + (item.confidence < SURE_FROM ? ' low' : '')}>${t(item.confidence < SURE_FROM ? 'uncertain' : 'sure')}</span>`}
                        </p>
                        ${dirt && html`<div class="verdict dirt" role="group" aria-labelledby="dirt-title">
                            <span id="dirt-title">${dirt.question[language]}</span>
                            <button type="button" class="secondary" onClick=${() => answerDirt(item, false)}>${t('yes')}</button>
                            <button type="button" class="secondary" onClick=${() => answerDirt(item, true)}>${t('no')}</button>
                        </div>`}
                        ${item.why && html`<p class="why">${item.why}</p>`}
                        ${isConditional(item, bin) && html`<p class="careful"><${Icon} name="warn" />${item.note}</p>`}
                        <ol class="steps">${steps.slice(0, 2).map(step => html`<li>${step}</li>`)}</ol>
                        ${steps.slice(2).map(step => html`<p class="note">${step}</p>`)}
                        ${item.note && !item.careful && html`<p class="note">${item.note}</p>`}
                        ${item.parts?.length > 0 && html`<div class="apart"><h3>${t('apart')}</h3><ul>${item.parts.map(part => {
                            const target = binFor(part, shownRegion);
                            return html`<li><i style=${{ background: target.color }}></i>${part.name} → ${target.name[language]}</li>`;
                        })}</ul></div>`}
                        ${bin.note && !own && html`<p class="fine">${bin.note[language]}</p>`}
                        ${source && html`<p class="fine source">${source.url
                            ? html`<a href=${source.url} target="_blank" rel="noopener noreferrer">${i18n.t(source.official ? 'rules.source' : 'rules.secondary', { publisher: source.publisher }, language)}</a>`
                            : i18n.t('rules.unverified', {}, language)}</p>`}
                        ${own && html`<p class="fine own">${t('mineOwn')}</p>`}
                        ${shownRegion !== region && html`<p class="fine">${t('rulesOf', { region: country(shownRegion) })}</p>`}
                        ${!unknown && !packs.DANGEROUS.includes(item.category) && html`<button type="button" class="differs" aria-haspopup="dialog" onClick=${() => openMine(shownRegion, item.category)}>${t('mineAsk')}</button>
                            ${loadFailed && html`<p class="fine" role="alert">${t('loadFailed')}</p>`}`}
                        ${!unknown && !dirt && !item.typed && verdict(item)}
                        ${!unknown && html`<div class="actions">
                            <button type="button" class="secondary" onClick=${() => shareItem(item, bin)}><${Icon} name="share" />${t('share')}</button>
                            <a class="secondary" href=${share.searchUrl(t('rulesSearch', { name: name(item), region: country(shownRegion) }))} target="_blank" rel="noopener noreferrer">
                                <${Icon} name="search" />${t('localRules')}</a>
                        </div>
                        <p class="status" role="status">${{ copied: t('shareCopied'), failed: t('shareFailed') }[sent?.state] || ''}</p>
                        ${sent?.state === 'failed' && html`<p class="address">${sent.text} ${share.address()}</p>`}`}
                    </div>
                </div>
                <footer>
                    ${scanned && installState && !settings.installHintDismissed && html`<div class="install-hint">
                        <p>${t('installText')}</p>
                        <button type="button" class="install-go" onClick=${() => { update({ installHintDismissed: true }); install(); }}>${t(installState === 'prompt' ? 'installNow' : 'installHow')}</button>
                        <button type="button" class="iconbtn" aria-label=${t('notNow')} onClick=${dismissHint}><${Icon} name="x" /></button>
                    </div>`}
                    ${result.typed ? html`<div class="pair">
                        <button type="button" class="primary" onClick=${() => openSheet('search')}>${t('searchAgain')}</button>
                        <button type="button" class="secondary" onClick=${back}>${t('useCamera')}</button>
                    </div>` : html`<button type="button" class="primary" onClick=${back}>${t('scanAgain')}</button>`}
                </footer>
            </section>`;
        }

        // "Is this right?", then what the item really is, then what was said.
        function verdict(item) {
            if (picking) return html`<section class="picking" aria-labelledby="picking-title">
                <h3 id="picking-title">${t('whatIsIt')}</h3>
                <div class="picks">${CORRECTIONS.filter(code => code !== 'deposit' || packs.returnsDeposit(shownRegion)).map(code => html`<button type="button" class="pill" onClick=${() => correctItem(item, code)}>${t('cat_' + code)}</button>`)}</div>
            </section>`;
            if (item.rated) return html`<p class="rated"><${Icon} name="check" />${t('rated_' + item.rated)}</p>`;
            return html`<div class="verdict" role="group" aria-labelledby="verdict-title">
                <span id="verdict-title">${t('isRight')}</span>
                <button type="button" class="secondary" onClick=${() => confirmItem(item)}>${t('yes')}</button>
                <button type="button" class="secondary" onClick=${() => setPicking(true)}>${t('no')}</button>
            </div>`;
        }

        function trouble() {
            const code = ['limit', 'offline', 'busy', 'unreadable'].includes(problem.code) ? problem.code : 'failed';
            const icons = { limit: 'clock', offline: 'cloud', busy: 'hourglass', failed: 'warn', unreadable: 'photo' };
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
                    ${code === 'limit' && window.Upgrade.configured() && html`<button type="button" class="primary" onClick=${openUpgrade}>${t('upgradeTitle')}</button>`}
                    ${code === 'unreadable' && html`<button type="button" class="primary" onClick=${choosePhoto}>${t('choosePhoto')}</button>`}
                    ${code !== 'limit' && problem.picture && html`<button type="button" class="primary" onClick=${() => once(() => send(problem.picture, problem.mirror))}>${t('tryAgain')}</button>`}
                    ${!['failed', 'unreadable'].includes(code) && html`<button type="button" class="secondary" onClick=${() => openSheet('search')}><${Icon} name="search" />${t('search')}</button>`}
                    <button type="button" class=${code === 'limit' && !window.Upgrade.configured() ? 'primary' : 'secondary'} onClick=${back}>${t(code === 'limit' ? 'close' : 'newPicture')}</button>
                </footer>
            </section>`;
        }

        function settingsSheet() {
            return html`<${Dialog} title=${t('settings')} closeLabel=${t('close')} onClose=${() => setSheet(null)}>
                <fieldset>
                    <legend>${t('language')}</legend>
                    <div class="choices">${store.LANGUAGES.map(code => html`<label class="choice" lang=${code}>
                        <input type="radio" name="language" value=${code} checked=${code === language} onChange=${() => choose({ language: code })} />
                        <span>${i18n.LANGUAGES[code]}</span></label>`)}</div>
                    ${i18n.status(language) === 'machine' && html`<p class="fine machine">${t('machine')}</p>
                        <button type="button" class="secondary in-english" lang="en" onClick=${() => choose({ language: 'en' })}>${i18n.LANGUAGES.en}</button>`}
                </fieldset>
                <fieldset>
                    <legend>${t('region')}</legend>
                    <input class="filter" type="search" autocomplete="off" spellcheck="false" maxlength="40" aria-label=${t('countryFilter')} placeholder=${t('countryFilter')}
                        value=${filter} onInput=${event => setFilter(event.target.value)} />
                    <p class="fine none" role="status">${countries.length ? '' : t('countryNone')}</p>
                    <div class="choices">${countries.map(code => html`<label class="choice" key=${code}>
                        <input type="radio" name="region" value=${code} checked=${code === region} onChange=${() => { setGeo(null); choose({ region: code }); }}
                            onClick=${() => suggestion && code === region && keepRegion()} />
                        <span>${country(code)}</span></label>`)}</div>
                    <p class="fine trust">${trust} ${t('regionNote')}</p>
                    <button type="button" class="secondary locate" disabled=${geo?.pending} onClick=${locate}><${Icon} name="pin" />${t('locate')}</button>
                    <p class="status" role="status">${loadFailed ? t('loadFailed') : geo?.part ? partText(geo.part) : geo ? t(geo.key, { region: geo.region && country(geo.region) }) : ''}</p>
                    ${geo?.part && html`<button type="button" class="secondary part-yes" onClick=${async () => { if (await choose({ region: geo.part })) setGeo({ key: 'located', region: geo.part }); }}>${t('suggestYes', { country: country(geo.part) })}</button>`}
                    <p class="fine">${t('geoNote')}</p>
                    <button type="button" class="row-link mine-row" aria-haspopup="dialog" onClick=${() => openMine(region)}><b>${t('mine')}</b><small>${t('mineShort')}</small></button>
                </fieldset>
                <fieldset>
                    <legend>${t('voice')}</legend>
                    <label class="switch"><input type="checkbox" role="switch" name="voice" checked=${Boolean(settings.voice) && canSpeak} disabled=${!canSpeak}
                        onChange=${event => { update({ voice: event.target.checked }); if (!event.target.checked) voice.stop(); }} />
                        <span><b>${t('voiceOn')}</b><small>${t(canSpeak ? 'voiceNote' : 'voiceNone')}</small></span></label>
                </fieldset>
                <fieldset>
                    <legend>${t('view')}</legend>
                    <div class="choices three">${['auto', 'phone', 'desktop'].map(code => html`<label class="choice">
                        <input type="radio" name="view" value=${code} checked=${code === mode.saved()} onChange=${() => pickView(code)} />
                        <span>${t('view_' + code)}</span></label>`)}</div>
                </fieldset>
                <nav>
                    ${installState && html`<button type="button" class="row-link install-row" onClick=${install}><b>${t('installApp')}</b><small>${t('installText')}</small></button>`}
                    ${window.Upgrade.configured() && html`<button type="button" class="row-link" onClick=${openUpgrade}><b>${t('upgradeTitle')}</b><small>${t(unlimited ? 'upgradeActive' : 'upgradeShort', { n: config.FREE_SCANS_PER_DAY })}</small></button>`}
                    <button type="button" class="row-link" onClick=${() => openSheet('reminders')}><b>${t('reminders')}</b><small>${t('remindersShort')}</small></button>
                    <button type="button" class="row-link" onClick=${() => mode.select('station')}><b>${t('station')}</b><small>${t('stationText')}</small></button>
                    <a class="row-link" href="../"><b>${t('classic')}</b></a>
                    <button type="button" class="row-link" onClick=${() => setPrivacy(true)}><b>${t('privacy')}</b><small>${t('aiNote')}</small></button>
                </nav>
            </${Dialog}>`;
        }

        function historySheet() {
            const stats = window.Impact.load();
            const entries = history.map(entry => ({ entry, things: thingsOf(entry), elsewhere: regionOf(entry) === region ? '' : ` · ${country(regionOf(entry))}` }));
            const all = entries.flatMap(({ things, elsewhere }) => things.filter(thing => thing.bin).map(({ bin }) => ({ bin, elsewhere })));
            const perBin = new Map();
            for (const { bin, elsewhere } of all) perBin.set(bin.id, { bin, elsewhere, count: (perBin.get(bin.id)?.count || 0) + 1 });
            const number = new Intl.NumberFormat(language);
            const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
            return html`<${Dialog} title=${t('history')} closeLabel=${t('close')} onClose=${() => setSheet(null)}>
                ${loadFailed && html`<p class="note" role="alert">${t('loadFailed')}</p>`}
                ${stats.items > 0 && html`<section class="impact" aria-labelledby="impact-title">
                    <h3 id="impact-title">${t('impact')}</h3>
                    <dl>
                        <div><dt>${t('sorted')}</dt><dd data-stat="sorted">${number.format(stats.items)}</dd></div>
                        <div><dt>${t('streak')}</dt><dd data-stat="streak">${number.format(stats.streak)}</dd></div>
                    </dl>
                    <ul class="milestones" aria-label=${t('milestones')}>${figures.milestones(stats).map(({ key, reached }) => html`<li class=${reached ? 'reached' : ''}>
                        ${reached && html`<${Icon} name="check" />`}<span>${t(key)}</span><span class="sr">: ${t(reached ? 'reached' : 'notReached')}</span></li>`)}</ul>
                    <p class="fine">${t('impactNote')}</p>
                </section>`}
                ${!history.length ? html`<p class="empty">${t('emptyHistory')}</p>` : html`
                    ${all.length > 0 && html`<section class="kept" aria-labelledby="kept-title">
                        <h3 id="kept-title">${t('kept')}</h3>
                        <ul class="bars">${[...perBin.values()].sort((a, b) => b.count - a.count).map(({ bin, count, elsewhere }) => html`<li>
                            <span>${bin.name[language]}${elsewhere}</span><b>${count}</b>
                            <i aria-hidden="true"><i style=${{ width: `${100 * count / all.length}%`, background: bin.color }}></i></i></li>`)}</ul>
                    </section>`}
                    <ul class="entries">${entries.map(({ entry, things, elsewhere }) => {
                        const title = things.map(({ item }) => name(item)).join(', ');
                        return html`<li key=${entry.id}>
                            <button type="button" class="entry" onClick=${() => open(entry, things[0].place)}>
                                <span class="thumb" style=${{ borderColor: things[0].bin?.color || 'var(--line)' }}>${entry.thumb && html`<img src=${entry.thumb} alt="" />`}</span>
                                <span>${things.map(({ item, bin }) => html`<span class="thing"><b>${name(item)}</b>${bin && html`<small class="to"><i style=${{ background: bin.color }}></i>${bin.name[language]}</small>`}</span>`)}
                                    <small>${date.format(entry.at)}${elsewhere}</small></span>
                            </button>
                            <button type="button" class="iconbtn" aria-label=${t('delete', { name: title })} onClick=${() => remove(entry.id)}><${Icon} name="trash" /></button>
                        </li>`;
                    })}</ul>
                    <button type="button" class="secondary danger" onClick=${clear}>${t(confirmClear ? 'clearConfirm' : 'clearAll')}</button>`}
            </${Dialog}>`;
        }

        function upgradeDialog() {
            const states = { checking: 'upgradeChecking', active: 'upgradeActive', invalid: 'upgradeInvalid', unknown: 'busyText' };
            return html`<${Dialog} title=${t('upgradeTitle')} closeLabel=${t('close')} onClose=${() => setUpgrade(null)}>
                <p>${t('upgradeText', { n: config.FREE_SCANS_PER_DAY })}</p>
                <a class="primary" href=${config.UPGRADE_URL} target="_blank" rel="noopener">${t('upgradeSubscribe')}</a>
                <form class="keyform" onSubmit=${activate}>
                    <label for="upgrade-key">${t('upgradeKey')}</label>
                    <input id="upgrade-key" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value=${upgrade.key}
                        onInput=${e => setUpgrade({ key: e.target.value, state: '' })} />
                    <button type="submit" class="secondary" disabled=${upgrade.state === 'checking'}>${t('upgradeActivate')}</button>
                    ${window.Upgrade.licenseKey() && html`<button type="button" class="secondary danger" onClick=${deactivate}>${t('upgradeRemove')}</button>`}
                </form>
                <p class="status" role="status">${upgrade.state && t(states[upgrade.state])}</p>
                ${config.PORTAL_URL && html`<a class="row-link" href=${config.PORTAL_URL} target="_blank" rel="noopener"><b>${t('upgradeManage')}</b></a>`}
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

        const keepRegion = () => { setSuggestion(null); update({ region }); };
        // Rules for a part of a country say what they leave out.
        const partText = id => i18n.t(`country.${id}.only`, {}, language);

        function countryQuestion() {
            const names = { country: suggestion.code && country(suggestion.code), region: country(region) };
            return html`<section class="suggest" aria-labelledby="suggest-title">
                <p id="suggest-title">${suggestion.ask ? t('suggestAsk', names) : suggestion.part ? partText(suggestion.code) : t(suggestion.known ? 'suggestUse' : 'suggestOther', names)}</p>
                ${loadFailed && html`<p role="alert">${t('loadFailed')}</p>`}
                <div class="pair">
                    ${suggestion.known
                        ? html`<button type="button" class="primary" onClick=${() => choose({ region: suggestion.code })}>${t('suggestYes', names)}</button>`
                        : html`<button type="button" class="primary" onClick=${() => openSheet('settings')}>${t('suggestChoose')}</button>`}
                    ${suggestion.part
                        ? html`<button type="button" class="secondary" onClick=${() => openSheet('settings')}>${t('suggestAnother')}</button>`
                        : html`<button type="button" class="secondary" onClick=${keepRegion}>${t('suggestKeep', names)}</button>`}
                </div>
            </section>`;
        }

        // ---- desktop: the camera on the left, this panel on the right ---
        function howTo() {
            return html`<section class="card howto-card" aria-labelledby="howto-title">
                <div class="scroll"><div class="info">
                    <h2 id="howto-title">${t('where')}</h2>
                    <ol class="howto">${[['show', 'deskStep1'], ['still', 'deskStep2'], ['drop', 'deskStep3']].map(([icon, key]) => html`<li>
                        <span aria-hidden="true"><${pieces.Icon} name=${icon} /></span><p>${t(key)}</p></li>`)}</ol>
                </div></div>
                <footer>
                    <button type="button" class="primary check" ref=${primary} disabled=${camera !== 'live'} onClick=${shoot}>${t('check')}</button>
                    <div class="pair">
                        <button type="button" class="secondary" onClick=${choosePhoto}>${t('choosePhoto')}</button>
                        ${searchButton('secondary')}
                    </div>
                    <p class="fine">${t('dropHint')}</p>
                </footer>
            </section>`;
        }

        const searchButton = look => html`<button type="button" class=${look} aria-haspopup="dialog" onClick=${() => openSheet('search')}><${Icon} name="search" />${t('search')}</button>`;

        const waiting = () => html`<section class="card waiting-card">
            <div class="scroll"><div class="info">
                <h2>${t('scanning')}</h2>
                <span class="wait-bar" aria-hidden="true"><i></i></span>
                <${Patience} t=${t} />
            </div></div>
            <footer><button type="button" class="secondary" onClick=${cancel}>${t('cancel')}</button></footer>
        </section>`;

        function bins() {
            const shown = phase === 'answer' && result.items[Math.min(index, result.items.length - 1)];
            const target = shown && shown.category !== 'unknown' ? binFor(shown, shownRegion) : null;
            const row = binsFor(shown ? shownRegion : region).filter(bin => bin.kind === 'bin' || bin.id === target?.id);
            return html`<${pieces.BinRow} bins=${row.map(bin => ({ ...bin, name: bin.name[language] }))} target=${target?.id} />`;
        }

        const settingsChip = html`<button type="button" class="chip settings" aria-haspopup="dialog" onClick=${() => openSheet('settings')}
            aria-label=${`${t('openSettings', { region: country(region), language: i18n.LANGUAGES[language] })} . ${country(region)} · ${language.toUpperCase()}`}>
            <${Icon} name="gear" /><span>${country(region)} · ${language.toUpperCase()}</span></button>`;
        const quotaChip = html`<span class=${'chip quota' + (left ? '' : ' warn')} title=${unlimited ? '' : t('leftLong', { n: left })}>${unlimited ? t('unlimited')
            : html`<span aria-hidden="true">${t('left', { n: left })}</span><span class="sr">${t('leftLong', { n: left })}</span>`}</span>`;
        const privacyLink = html`<button type="button" class="privacy-link" aria-haspopup="dialog" onClick=${() => setPrivacy(true)}>${t('aiNote')} · <u>${t('privacy')}</u></button>`;

        // A failed picture stays in view too.
        const shownPicture = phase !== 'live' && (result?.picture ? result : phase === 'problem' && problem.picture ? problem : null);
        const resting = phase === 'live' || phase === 'scanning';
        return html`<main class=${desktop ? 'phone desk' : 'phone'} data-phase=${phase} data-camera=${camera} data-mirrored=${mirrored ? 'yes' : 'no'}>
            <h1 class="sr">EasyBin</h1>
            <div class="view">
                <video ref=${video} playsinline muted autoplay aria-hidden="true"></video>
                ${shownPicture && html`<img class=${'freeze' + (shownPicture.mirror ? ' mirror' : '') + (shownPicture.small ? ' small' : '')} src=${shownPicture.picture} alt="" />`}
                ${desktop && cameraProblem && !shownPicture && html`<${Icon} name="camOff" />`}
                ${resting && (camera === 'live' || phase === 'scanning') && html`<div class="reticle" aria-hidden="true"></div>`}
                ${phase === 'scanning' && html`<div class="sweep" aria-hidden="true"></div>`}
            </div>

            <header class="top">
                ${desktop ? html`<span class="brand"><${pieces.Logo} />EasyBin</span>` : settingsChip}
                <span class="spacer"></span>
                ${torch.supported && resting && html`<button type="button" class="chip round torch" aria-pressed=${torch.on ? 'true' : 'false'} aria-label=${t(torch.on ? 'torchOff' : 'torchOn')} onClick=${toggleTorch}><${Icon} name="torch" /></button>`}
                ${quotaChip}
                ${desktop && html`<button type="button" class="chip" aria-haspopup="dialog" onClick=${() => openSheet('history')}><${Icon} name="history" /><span>${t('history')}</span></button>`}
                ${desktop && settingsChip}
            </header>
            ${!online && html`<p class="banner" role="status">${t('offlineBanner')}</p>`}

            ${suggestion && phase === 'live' && countryQuestion()}
            ${cameraProblem && phase === 'live' && html`<section class="nocam" aria-labelledby="nocam-title">
                <span class="badge"><${Icon} name="camOff" /></span>
                <h2 id="nocam-title">${t(cameraProblem[0])}</h2>
                <p>${t(cameraProblem[1])}</p>
                <button type="button" class="primary" ref=${primary} onClick=${choosePhoto}>${t('choosePhoto')}</button>
                ${searchButton('secondary')}
                ${camera !== 'none' && html`<button type="button" class="secondary" onClick=${startCamera}>${t('retryCamera')}</button>`}
            </section>`}

            ${desktop && phase === 'live' && !cameraProblem && howTo()}
            ${desktop && phase === 'scanning' && waiting()}
            ${desktop && html`<div class="bins">${privacyLink}${bins()}</div>`}

            ${!desktop && resting && html`<div class=${'bottom' + (cameraProblem ? ' plain' : '')}>
                ${!cameraProblem && phase === 'live' && searchButton('chip find-open')}
                ${phase === 'scanning' && html`<button type="button" class="chip find-open" onClick=${cancel}><${Icon} name="x" />${t('cancel')}</button>`}
                <p class="hint">${hint}</p>
                <div class="controls">
                    <button type="button" class="side" aria-haspopup="dialog" onClick=${() => openSheet('history')}><${Icon} name="history" /><span>${t('history')}</span></button>
                    ${!cameraProblem ? html`
                        <button type="button" class=${'shutter' + (left ? '' : ' locked')} ref=${primary} aria-label=${t('shutter')}
                            disabled=${phase === 'scanning' || camera !== 'live'} onClick=${shoot}><span></span></button>
                        <button type="button" class="side" disabled=${phase === 'scanning'} onClick=${choosePhoto}><${Icon} name="photo" /><span>${t('photo')}</span></button>`
                    : html`<span></span><span></span>`}
                </div>
                ${privacyLink}
            </div>`}

            ${phase === 'answer' && answer()}
            ${phase === 'problem' && trouble()}

            <input ref=${picker} class="picker" type="file" accept="image/*" hidden onChange=${picked} />
            <p class="sr" role="status" aria-live="polite">${phase === 'scanning' ? t('scanning') : ''}</p>

            ${sheet === 'settings' && settingsSheet()}
            ${sheet === 'history' && historySheet()}
            ${sheet === 'reminders' && html`<${Dialog} key="reminders" title=${t('reminders')} closeLabel=${t('close')} onClose=${() => setSheet('settings')}>
                <${window.EasyBin.CollectionReminders} language=${language} t=${t} bins=${binsFor(region).filter(bin => bin.kind === 'bin').map(bin => bin.name[language])} />
            </${Dialog}>`}
            ${sheet === 'search' && html`<${Dialog} title=${t('search')} look="at-top" closeLabel=${t('close')} onClose=${() => setSheet(null)}>
                ${language !== 'en' && window.EasyBin.searchItems?.('battery', { lang: language })[0]?.name === 'battery'
                    && html`<p class="note">${t('searchEnglish')}</p>`}
                ${window.EasyBin.ItemSearch
                    ? html`<${window.EasyBin.ItemSearch} language=${language} region=${region} t=${t} Icon=${Icon} onPick=${showItem} />`
                    : html`<p class="note" role="alert">${t('loadFailed')}</p>`}
            </${Dialog}>`}
            ${mine && html`<${Dialog} key="mine" title=${t('mine')} closeLabel=${t('close')} onClose=${() => setMine(null)}>
                <${window.EasyBin.MyBins} region=${mine.region} category=${mine.category} language=${language} country=${country(mine.region)} t=${t} onChange=${() => setTick(n => n + 1)} />
            </${Dialog}>`}
            ${guide && installState && installGuide()}
            ${upgrade && upgradeDialog()}
            ${privacy && html`<${Dialog} title=${t('privacy')} closeLabel=${t('close')} onClose=${() => setPrivacy(false)}>
                <p>${t('privacyText1')}</p><p>${t('privacyText2')}</p><p>${t('privacyText3')}</p>
            </${Dialog}>`}
        </main>`;
    }

    const EasyBin = (window.EasyBin = window.EasyBin || {});
    (EasyBin.layouts ||= {}).phone = root => render(html`<${App} />`, root);
})();
