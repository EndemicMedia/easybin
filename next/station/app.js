/** Station layout: a screen at a recycling point. People walk up and show an item. */
(function () {
    const EasyBin = (window.EasyBin = window.EasyBin || {});

    const FRAME = { width: 64, height: 48 };
    const SAMPLE_MS = 150;
    const ANSWER_MS = 8000;
    const RETURN_MS = { answer: ANSWER_MS, unsure: 6000, busy: 8000, offline: 8000, failed: 6000 };
    const LANGUAGE_RESET_MS = 60000;
    const CAMERA_RETRY_MS = 5000;
    const HOLD_SETUP_MS = 2000;
    const PATIENCE_MS = [8000, 18000]; // answers take 4 to 26 seconds
    const LANGUAGE_LABELS = { en: 'English', de: 'Deutsch', it: 'Italiano', pt: 'Português' };
    const REGION_LABELS = { us: 'USA', de: 'Deutschland', it: 'Italia', br: 'Brasil' };

    /* ---------- station settings ---------- */

    // Black or white, whichever reads better on the colour.
    function textOn(hex) {
        const [r, g, b] = [1, 3, 5].map(i => {
            const c = parseInt(hex.slice(i, i + 2), 16) / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff';
    }

    // Every bin of the region in the saved order, with the saved changes.
    function binEntries(station, region) {
        const all = EasyBin.binsFor(region);
        const saved = (station.bins && station.bins[region]) || [];
        const ordered = saved.filter(entry => all.some(bin => bin.id === entry.id));
        for (const bin of all) {
            if (!ordered.some(entry => entry.id === bin.id)) {
                ordered.push({ id: bin.id, enabled: !saved.length && bin.kind === 'bin' });
            }
        }
        return ordered.map(entry => ({ ...entry, base: all.find(bin => bin.id === entry.id) }));
    }

    const styled = (entry, language) => ({
        id: entry.id,
        name: (entry.name || '').trim() || entry.base.name[language],
        color: entry.color || entry.base.color,
        textColor: entry.color ? textOn(entry.color) : entry.base.textColor
    });

    function readConfig() {
        const settings = EasyBin.store.settings();
        const station = settings.station || {};
        return {
            region: EasyBin.REGIONS.includes(settings.region) ? settings.region : 'us',
            language: EasyBin.store.LANGUAGES.includes(settings.language) ? settings.language : 'en',
            bins: station.bins || {},
            autoCapture: station.autoCapture !== false,
            sensitivity: station.sensitivity || 'medium',
            cameraId: station.cameraId || ''
        };
    }

    /* ---------- drawings ---------- */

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

    const binIcon = id => id.slice(id.indexOf('-') + 1);

    function Logo() {
        const { html } = window.htmPreact;
        return html`<svg class="logo-mark" viewBox="0 0 48 48" aria-hidden="true">
            <rect width="48" height="48" rx="9"/>
            <path d="M11 16h26M14.5 16l2 21h15l2-21M19 26l4 4 7-8"/>
        </svg>`;
    }

    /* ---------- camera ---------- */

    function useCamera(videoRef, cameraId) {
        const { useState, useEffect } = window.htmPreact;
        const [camera, setCamera] = useState({ status: 'starting', stream: null });

        useEffect(() => {
            let stream = null;
            let timer = null;
            let stopped = false;
            let opening = false;

            const stop = () => stream && stream.getTracks().forEach(track => track.stop());

            const fail = () => {
                if (stopped) return;
                stop();
                stream = null;
                setCamera({ status: 'missing', stream: null });
                clearTimeout(timer);
                timer = setTimeout(open, CAMERA_RETRY_MS);
            };

            const request = video => navigator.mediaDevices.getUserMedia({ video, audio: false });

            async function open() {
                if (stopped || opening || stream) return;
                opening = true;
                try {
                    const automatic = { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } };
                    let next;
                    try {
                        next = await request(cameraId ? { deviceId: { exact: cameraId } } : automatic);
                    } catch (error) {
                        if (!cameraId) throw error;
                        next = await request(automatic); // the chosen camera was unplugged
                    }
                    if (stopped) {
                        next.getTracks().forEach(track => track.stop());
                        return;
                    }
                    stream = next;
                    stream.getVideoTracks()[0].addEventListener('ended', fail);
                    videoRef.current.srcObject = stream;
                    videoRef.current.play().catch(() => {});
                    setCamera({ status: 'ready', stream });
                } catch (error) {
                    fail();
                } finally {
                    opening = false;
                }
            }

            open();
            // An unplugged camera does not always end its track.
            const watch = setInterval(() => {
                if (!stream) return;
                if (stream.getVideoTracks()[0].readyState === 'ended') fail();
                // Browsers can pause the video, for example after the screen was off.
                else if (videoRef.current.paused && !document.hidden) videoRef.current.play().catch(() => {});
            }, 2000);
            return () => {
                stopped = true;
                clearTimeout(timer);
                clearInterval(watch);
                stop();
            };
        }, [cameraId]);

        return camera;
    }

    const canvases = {};
    function draw(video, key, width, height) {
        const canvas = canvases[key] || (canvases[key] = document.createElement('canvas'));
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: key === 'small' });
        context.drawImage(video, 0, 0, width, height);
        return { canvas, context };
    }

    const videoReady = video => video && video.readyState >= 2 && video.videoWidth > 0;

    // A stopped or unplugged camera leaves a black or frozen picture behind.
    function cameraLive(video) {
        const track = video.srcObject && video.srcObject.getVideoTracks()[0];
        return Boolean(track) && track.readyState === 'live' && !track.muted;
    }

    function grayFrame(video) {
        const { context } = draw(video, 'small', FRAME.width, FRAME.height);
        const { data } = context.getImageData(0, 0, FRAME.width, FRAME.height);
        const gray = new Uint8Array(FRAME.width * FRAME.height);
        for (let i = 0; i < gray.length; i++) {
            gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
        }
        return gray;
    }

    function photo(video) {
        const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
        const { canvas } = draw(video, 'photo', Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale));
        return canvas.toDataURL('image/jpeg', 0.8);
    }

    /* ---------- screens ---------- */

    function BinRow({ bins, target }) {
        const { html } = window.htmPreact;
        return html`<ol class="binrow" style=${`--count:${bins.length}`}>
            ${bins.map(bin => html`<li key=${bin.id} data-bin=${bin.id} class=${bin.id === target ? 'bin is-target' : target ? 'bin is-other' : 'bin'}
                    style=${`--bin:${bin.color};--bin-text:${bin.textColor}`} aria-current=${bin.id === target ? 'true' : undefined}>
                ${bin.id === target && html`<${Icon} name="arrow" className="arrow"/>`}
                <${Icon} name=${binIcon(bin.id)}/>
                <span class="bin-name">${bin.name}</span>
            </li>`)}
        </ol>`;
    }

    // The panel never grows: long texts get smaller, the details before the title.
    const FITS = [[1, 1], [.9, 1], [.8, 1], [.8, .88], [.72, .78], [.64, .68], [.56, .6]];

    function Panel({ kind, look = '', fitKey, children, ...rest }) {
        const { html, useRef, useLayoutEffect } = window.htmPreact;
        const ref = useRef(null);
        useLayoutEffect(() => {
            const fit = () => {
                const el = ref.current;
                for (const [detail, title] of FITS) {
                    el.style.setProperty('--detail', detail);
                    el.style.setProperty('--title', title);
                    if (el.scrollHeight <= el.clientHeight + 1) break;
                }
            };
            fit();
            window.addEventListener('resize', fit);
            return () => window.removeEventListener('resize', fit);
        }, [fitKey]);
        return html`<section ref=${ref} class=${`panel ${kind}`} style=${look} ...${rest}>${children}</section>`;
    }

    function HowTo({ t, holding, button }) {
        const { html } = window.htmPreact;
        return html`<${Panel} kind="howto" fitKey=${t}>
            <h1>${t.title}</h1>
            <p class="sub">${t.sub}</p>
            <ol class=${holding ? 'at-step-2' : ''}>
                ${[['show', t.step1], ['still', t.step2], ['drop', t.step3]].map(([icon, text]) => html`<li>
                    <${Icon} name=${icon}/><span>${text}</span>
                </li>`)}
            </ol>
            ${button}
        <//>`;
    }

    function Message({ icon, title, text, button }) {
        const { html } = window.htmPreact;
        return html`<${Panel} kind="message" fitKey=${title + text} role="status">
            <${Icon} name=${icon} className="icon state-icon"/>
            <h1>${title}</h1>
            <p>${text}</p>
            ${button}
        <//>`;
    }

    // An answer can take half a minute, so the text changes to show that it is still working.
    function Looking({ t }) {
        const { html, useState, useEffect } = window.htmPreact;
        const [stage, setStage] = useState(0);
        useEffect(() => {
            const timers = PATIENCE_MS.map((ms, i) => setTimeout(() => setStage(i + 1), ms));
            return () => timers.forEach(clearTimeout);
        }, []);
        return html`<${Message} icon="looking" title=${t.taken} text=${[t.takenText, t.stillLooking, t.longLooking][stage]}/>`;
    }

    function Answer({ result, language, t }) {
        const { html } = window.htmPreact;
        const { item, here, others } = result;
        const name = here ? here.name : item.bin.name[language];
        const longest = Math.max(...name.split(/[\s-]+/).map(word => word.length));
        const look = here || { color: item.bin.color, textColor: item.bin.textColor };
        return html`<${Panel} kind=${here ? 'answer' : 'answer elsewhere'} role="status" fitKey=${`${language} ${name}`}
                look=${`--answer:${look.color};--answer-text:${look.textColor};--longest:${longest}`}>
            ${!here && html`<p class="not-here">${t.notHere}</p>`}
            <div class="where">
                <${Icon} name=${binIcon(item.bin.id)}/>
                <p class="lead">${here ? t.putIn : t.takeTo}</p>
            </div>
            <h1 class="bin-title">${name}</h1>
            <ul class="steps">
                ${item.bin.steps.slice(0, 3).map(step => html`<li>${step[language]}</li>`)}
            </ul>
            ${item.tip && html`<p class="tip">${item.tip}</p>`}
            ${others.length > 0 && html`<p class="also">${t.also}: ${others.map(o => `${o.name} → ${o.bin}`).join(', ')}</p>`}
            <span class="countdown" style=${`animation-duration:${ANSWER_MS}ms`}></span>
        <//>`;
    }

    function Preview({ stream, label }) {
        const { html, useRef, useEffect } = window.htmPreact;
        const ref = useRef(null);
        useEffect(() => {
            ref.current.srcObject = stream;
            if (stream) ref.current.play().catch(() => {});
        }, [stream]);
        return html`<video class="preview" ref=${ref} autoplay muted playsinline aria-label=${label}></video>`;
    }

    function Setup({ config, stream, onCamera, onSave, onCancel }) {
        const { html, useState, useEffect } = window.htmPreact;
        const [draft, setDraft] = useState(config);
        const [cameras, setCameras] = useState([]);
        const t = EasyBin.stationStrings[config.language];
        const entries = binEntries(draft, draft.region);
        const change = changes => setDraft(current => ({ ...current, ...changes }));

        useEffect(() => {
            const list = navigator.mediaDevices && navigator.mediaDevices.enumerateDevices
                ? navigator.mediaDevices.enumerateDevices() : Promise.resolve([]);
            list.then(devices => setCameras(devices.filter(d => d.kind === 'videoinput' && d.deviceId))).catch(() => {});
        }, []);

        const setEntries = next => change({
            bins: { ...draft.bins, [draft.region]: next.map(({ base, ...entry }) => entry) }
        });
        const edit = (index, changes) => setEntries(entries.map((e, i) => (i === index ? { ...e, ...changes } : e)));
        const move = (index, by) => {
            // A bin that is here moves past the ones that are not, so the preview changes with every press.
            let other = index + by;
            while (entries[index].enabled && entries[other] && !entries[other].enabled) other += by;
            if (!entries[other]) return;
            const next = entries.slice();
            next[index] = entries[other];
            next[other] = entries[index];
            setEntries(next);
        };
        const enabled = entries.filter(e => e.enabled).map(e => styled(e, draft.language));

        const fullscreen = () => {
            const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
            if (action) action.catch(() => {});
        };

        return html`<form class="setup" role="dialog" aria-labelledby="setup-title"
                onSubmit=${event => { event.preventDefault(); if (enabled.length) onSave(draft); }}>
            <header><h1 id="setup-title">${t.setup}</h1></header>
            <div class="setup-body">
                <div class="fields">
                    <${Preview} stream=${stream} label=${t.preview}/>
                    <label>${t.camera}
                        <select name="camera" value=${draft.cameraId} onChange=${e => { change({ cameraId: e.target.value }); onCamera(e.target.value); }}>
                            <option value="">${t.anyCamera}</option>
                            ${cameras.map((c, i) => html`<option value=${c.deviceId}>${c.label || `${t.camera} ${i + 1}`}</option>`)}
                        </select></label>
                    <label>${t.region}
                        <select name="region" value=${draft.region} onChange=${e => change({ region: e.target.value })}>
                            ${EasyBin.REGIONS.map(r => html`<option value=${r}>${REGION_LABELS[r]}</option>`)}
                        </select></label>
                    <label>${t.language}
                        <select name="language" value=${draft.language} onChange=${e => change({ language: e.target.value })}>
                            ${EasyBin.store.LANGUAGES.map(l => html`<option value=${l}>${LANGUAGE_LABELS[l]}</option>`)}
                        </select></label>
                    <label class="check"><input type="checkbox" name="auto" checked=${draft.autoCapture}
                        onChange=${e => change({ autoCapture: e.target.checked })}/> ${t.auto}</label>
                    <label>${t.sensitivity}
                        <select name="sensitivity" value=${draft.sensitivity} disabled=${!draft.autoCapture}
                                onChange=${e => change({ sensitivity: e.target.value })}>
                            ${['low', 'medium', 'high'].map(s => html`<option value=${s}>${t[s]}</option>`)}
                        </select></label>
                    <button type="button" class="secondary" onClick=${fullscreen}>${t.fullscreen}</button>
                </div>
                <fieldset aria-labelledby="setup-bins">
                    <h2 id="setup-bins">${t.bins}</h2>
                    <p>${t.binsHelp}</p>
                    <ul class="bin-editor">
                        ${entries.map((entry, i) => {
                            const look = styled(entry, draft.language);
                            return html`<li key=${entry.id} data-bin=${entry.id}>
                                <label class="check"><input type="checkbox" checked=${entry.enabled}
                                    onChange=${e => edit(i, { enabled: e.target.checked })}/> ${t.use}</label>
                                <input type="color" aria-label=${`${t.colour}: ${look.name}`} value=${look.color.toLowerCase()}
                                    onInput=${e => edit(i, { color: e.target.value })}/>
                                <input type="text" maxlength="40" aria-label=${`${t.name}: ${entry.base.name[draft.language]}`}
                                    placeholder=${entry.base.name[draft.language]} value=${entry.name || ''}
                                    onInput=${e => edit(i, { name: e.target.value })}/>
                                <button type="button" class="move" data-move="left" aria-label=${`${t.left}: ${look.name}`} disabled=${i === 0} onClick=${() => move(i, -1)}>↑</button>
                                <button type="button" class="move" data-move="right" aria-label=${`${t.right}: ${look.name}`} disabled=${i === entries.length - 1} onClick=${() => move(i, 1)}>↓</button>
                            </li>`;
                        })}
                    </ul>
                </fieldset>
            </div>
            <footer>
                <${BinRow} bins=${enabled}/>
                ${!enabled.length && html`<p class="need" role="alert">${t.needBin}</p>`}
                <div class="actions">
                    <button type="button" class="secondary" onClick=${onCancel}>${t.cancel}</button>
                    <button type="submit" class="primary" disabled=${!enabled.length}>${t.save}</button>
                </div>
            </footer>
        </form>`;
    }

    /* ---------- app ---------- */

    function Station() {
        const { html, useState, useEffect, useRef } = window.htmPreact;
        const appConfig = window.AppConfig || {};
        const [config, setConfig] = useState(readConfig);
        const [language, setLanguage] = useState(config.language);
        const [phase, setPhase] = useState({ name: 'idle' });
        const [hold, setHold] = useState(0);
        const [setupOpen, setSetupOpen] = useState(() => new URLSearchParams(location.search).get('setup') === '1');
        const [online, setOnline] = useState(navigator.onLine !== false);
        const [limited, setLimited] = useState(() => window.DailyLimit.reached(appConfig.FREE_SCANS_PER_DAY));
        const videoRef = useRef(null);
        const serverLimitUntil = useRef(0);
        const sequence = useRef(0);
        const holdTimer = useRef(null);
        const [previewId, setPreviewId] = useState(null); // the camera being tried in setup
        const { status: camera, stream } = useCamera(videoRef, previewId === null ? config.cameraId : previewId);
        const presenceRef = useRef(null);
        if (!presenceRef.current) presenceRef.current = EasyBin.presence.createPresence({ sensitivity: config.sensitivity });
        const t = EasyBin.stationStrings[language];

        const screen = setupOpen ? 'setup'
            : phase.name === 'answer' || phase.name === 'unsure' ? phase.name
            : limited ? 'limit'
            : !online ? 'offline'
            : camera === 'missing' ? 'noCamera'
            : phase.name === 'idle' && hold > 0 ? 'hold'
            : phase.name;

        // The sampling loop and the key handler live longer than one render.
        const live = useRef({});

        async function capture() {
            const video = videoRef.current;
            const { screen: now, language: spoken, config: current } = live.current;
            if (live.current.looking || ['setup', 'answer', 'limit', 'offline', 'noCamera'].includes(now) || !videoReady(video)) return;
            if (window.DailyLimit.reached(appConfig.FREE_SCANS_PER_DAY)) {
                setLimited(true);
                return;
            }
            live.current.looking = true;
            const id = ++sequence.current;
            presenceRef.current.captured(performance.now());
            setHold(0);
            const picture = photo(video);
            setPhase({ name: 'looking', id, picture });
            try {
                const { items } = await EasyBin.scan(picture, {
                    region: current.region,
                    language: spoken,
                    endpoint: appConfig.SCAN_ENDPOINT,
                    model: appConfig.SCAN_MODEL
                });
                window.DailyLimit.record();
                if (id !== sequence.current) return;
                const known = items.filter(item => item.category !== 'unknown');
                setPhase(known.length ? { name: 'answer', items: known, id, picture } : { name: 'unsure', id });
            } catch (error) {
                if (id !== sequence.current) return;
                if (error.code === 'limit') {
                    const reset = Date.parse(error.resetAt);
                    serverLimitUntil.current = reset > Date.now() ? reset : Date.now() + 3600000;
                    setLimited(true);
                    setPhase({ name: 'idle' });
                } else {
                    const name = ['busy', 'offline'].includes(error.code) ? error.code : 'failed';
                    setPhase({ name, id });
                }
            } finally {
                if (id === sequence.current) live.current.looking = false;
            }
        }

        Object.assign(live.current, { screen, language, config, phase: phase.name, capture });

        // Automatic capture.
        useEffect(() => {
            presenceRef.current = EasyBin.presence.createPresence({ sensitivity: config.sensitivity });
            setHold(0);
        }, [config.sensitivity, config.cameraId, config.autoCapture]);

        // Another camera may be plugged in: learn its empty scene again.
        useEffect(() => {
            if (camera === 'missing') presenceRef.current.reset();
        }, [camera]);

        useEffect(() => {
            let paused = false;
            const timer = setInterval(() => {
                const video = videoRef.current;
                const { screen: now, config: current } = live.current;
                if (document.hidden || now === 'setup' || !current.autoCapture || now === 'noCamera' || !videoReady(video) || !cameraLive(video)) {
                    if (!paused) presenceRef.current.pause();
                    paused = true;
                    setHold(0);
                    return;
                }
                const time = performance.now();
                if (paused) presenceRef.current.resume(time);
                paused = false;
                const armed = now === 'idle' || now === 'hold';
                const seen = presenceRef.current.push(grayFrame(video), time, armed);
                setHold(armed && seen.state === 'holding' && seen.progress > 0.1 ? seen.progress : 0);
                if (seen.capture) live.current.capture();
            }, SAMPLE_MS);
            return () => clearInterval(timer);
        }, []);

        // Every result goes away by itself.
        useEffect(() => {
            if (!RETURN_MS[phase.name]) return undefined;
            const timer = setTimeout(() => setPhase({ name: 'idle' }), RETURN_MS[phase.name]);
            return () => clearTimeout(timer);
        }, [phase]);

        // The next visitor gets the station's own language again.
        useEffect(() => {
            if (language === config.language || phase.name !== 'idle') return undefined;
            const timer = setTimeout(() => setLanguage(config.language), LANGUAGE_RESET_MS);
            return () => clearTimeout(timer);
        }, [language, config.language, phase.name]);

        useEffect(() => {
            document.documentElement.lang = language;
        }, [language]);

        useEffect(() => {
            const connection = () => setOnline(navigator.onLine !== false);
            const limit = () => setLimited(window.DailyLimit.reached(appConfig.FREE_SCANS_PER_DAY)
                || Date.now() < serverLimitUntil.current);
            const key = event => {
                if (event.key === 'Escape' && live.current.screen === 'setup') {
                    live.current.closeSetup();
                    return;
                }
                if ((event.key !== ' ' && event.key !== 'Enter') || event.repeat) return;
                if (event.target.closest && event.target.closest('button, input, select, form')) return;
                event.preventDefault();
                live.current.capture();
            };
            let lock = null;
            const awake = () => {
                if (document.hidden || !navigator.wakeLock) return;
                navigator.wakeLock.request('screen').then(value => { lock = value; }).catch(() => {});
            };
            awake();
            const limitTimer = setInterval(limit, 1000);
            window.addEventListener('online', connection);
            window.addEventListener('offline', connection);
            window.addEventListener('keydown', key);
            document.addEventListener('visibilitychange', awake);
            return () => {
                clearInterval(limitTimer);
                window.removeEventListener('online', connection);
                window.removeEventListener('offline', connection);
                window.removeEventListener('keydown', key);
                document.removeEventListener('visibilitychange', awake);
                if (lock) lock.release().catch(() => {});
            };
        }, []);

        const pressLogo = () => {
            clearTimeout(holdTimer.current);
            holdTimer.current = setTimeout(() => setSetupOpen(true), HOLD_SETUP_MS);
        };
        const releaseLogo = () => clearTimeout(holdTimer.current);

        const closeSetup = () => {
            setSetupOpen(false);
            setPreviewId(null);
            presenceRef.current.reset();
            setPhase({ name: 'idle' });
        };
        live.current.closeSetup = closeSetup;
        const save = draft => {
            const { region, language: preferred, bins, autoCapture, sensitivity, cameraId } = draft;
            EasyBin.store.save({ region, language: preferred, station: { bins, autoCapture, sensitivity, cameraId } });
            sequence.current++;
            live.current.looking = false;
            setConfig(readConfig());
            setLanguage(preferred);
            closeSetup();
        };

        const entries = binEntries(config, config.region).filter(entry => entry.enabled);
        const bins = entries.map(entry => styled(entry, language));

        let result = null;
        if (screen === 'answer') {
            const at = item => bins.find(bin => bin.id === item.bin.id) || null;
            const [item, ...rest] = phase.items;
            result = {
                item,
                here: at(item),
                others: rest.map(other => ({ name: other.name, bin: at(other) ? at(other).name : `${other.bin.name[language]} (${t.notHere})` }))
            };
        }
        const canCheck = ['idle', 'hold', 'unsure', 'busy', 'failed'].includes(screen);
        // The picture that is judged replaces the live camera until the answer goes away.
        const picture = screen === 'looking' || screen === 'answer' ? phase.picture : null;
        const messages = {
            unsure: [t.unsure, t.unsureText],
            offline: [t.offline, t.offlineText],
            busy: [t.busy, t.busyText],
            failed: [t.failed, t.failedText],
            limit: [t.limit, t.limitText],
            noCamera: [t.noCamera, t.noCameraText]
        };
        const button = canCheck && html`<button type="button" class="check-button" disabled=${camera !== 'ready'}
            onClick=${event => { event.currentTarget.blur(); capture(); }}>${t.check}</button>`;

        return html`<div class="station" data-screen=${screen}>
            <header class="top" inert=${setupOpen}>
                <div class="brand" data-testid="logo" onPointerDown=${pressLogo} onPointerUp=${releaseLogo}
                        onPointerLeave=${releaseLogo} onPointerCancel=${releaseLogo} onContextMenu=${e => e.preventDefault()}>
                    <${Logo}/><span>EasyBin</span>
                </div>
                <nav class="languages" aria-label="Language">
                    ${EasyBin.store.LANGUAGES.map(code => html`<button type="button" lang=${code} data-lang=${code}
                        aria-pressed=${code === language ? 'true' : 'false'}
                        onClick=${event => { setLanguage(code); event.currentTarget.blur(); }}>${LANGUAGE_LABELS[code]}</button>`)}
                </nav>
            </header>
            <main inert=${setupOpen}>
                <div class="camera">
                    <video ref=${videoRef} autoplay muted playsinline aria-label=${t.preview}></video>
                    ${screen === 'noCamera' && html`<div class="no-picture"><${Icon} name="noCamera"/></div>`}
                    ${picture && html`<img class="frozen" src=${picture} alt=${t.taken}/>`}
                    ${canCheck && html`<svg class="guide" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <path d="M1 13V1h9M90 1h9v12M99 87v12h-9M10 99H1V87"/></svg>`}
                    ${screen === 'hold' && html`<div class="plate" role="status">
                        <h2>${t.hold}</h2>
                        <span class="bar"><span style=${`transform:scaleX(${hold.toFixed(2)})`}></span></span>
                    </div>`}
                    ${screen === 'looking' && html`<div class="plate" role="status">
                        <h2>${t.looking}</h2>
                        <span class="bar"><span class="waiting"></span></span>
                    </div>`}
                    ${result && html`<p class="plate item-name">${result.item.name}</p>`}
                </div>
                ${(screen === 'idle' || screen === 'hold') && html`<${HowTo} t=${t} holding=${screen === 'hold'} button=${button}/>`}
                ${screen === 'looking' && html`<${Looking} key=${phase.id} t=${t}/>`}
                ${result && html`<${Answer} key=${phase.id} result=${result} language=${language} t=${t}/>`}
                ${messages[screen] && html`<${Message} key=${screen} icon=${screen} title=${messages[screen][0]} text=${messages[screen][1]} button=${button}/>`}
            </main>
            ${screen !== 'setup' && html`<footer class="bottom">
                <p class="notice">${canCheck || screen === 'looking' ? t.notice : ''}</p>
                <${BinRow} bins=${bins} target=${result && result.here ? result.here.id : null}/>
            </footer>`}
            ${setupOpen && html`<${Setup} config=${config} stream=${stream} onCamera=${setPreviewId} onSave=${save} onCancel=${closeSetup}/>`}
        </div>`;
    }

    (EasyBin.layouts = EasyBin.layouts || {}).station = root => {
        const { html, render } = window.htmPreact;
        render(html`<${Station}/>`, root);
    };
})();
