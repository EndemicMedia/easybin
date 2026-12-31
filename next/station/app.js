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

    function Logo() {
        const { html } = window.htmPreact;
        return html`<svg class="logo-mark" viewBox="0 0 48 48" aria-hidden="true">
            <rect width="48" height="48" rx="12" fill="#1B6E2C"/>
            <path d="M14 18h20l-2.4 20a3 3 0 0 1-3 2.6h-9.200a3 3 0 0 1-3-2.6z" fill="#fff"/>
            <path d="M12 14h24M20 14v-4h8v4" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>
            <path d="M19 28l4 4 7-8" stroke="#1B6E2C" stroke-width="3.500" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
    }

    function StepPicture({ step }) {
        const { html } = window.htmPreact;
        const bottle = html`<g>
            <rect x="44" y="12" width="12" height="9" rx="2" fill="#1456A0"/>
            <path d="M44 21h12v6c6 4 8 8 8 14v30a6 6 0 0 1-6 6H42a6 6 0 0 1-6-6V41c0-6 2-10 8-14z" fill="#8ed1c0" stroke="#14201a" stroke-width="3"/>
            <rect x="36" y="46" width="28" height="16" fill="#fff" stroke="#14201a" stroke-width="3"/>
        </g>`;
        const hand = html`<path d="M22 96c2-12 6-20 14-26l8-2h24c7 0 7 9 0 9H56c10 1 18-2 24-6 6-3 10 4 5 8-10 9-20 15-33 17z" fill="#f2b98f" stroke="#14201a" stroke-width="3" stroke-linejoin="round"/>`;
        if (step === 1) {
            return html`<svg viewBox="0 0 100 100" aria-hidden="true">${bottle}${hand}</svg>`;
        }
        if (step === 2) {
            return html`<svg viewBox="0 0 100 100" aria-hidden="true">
                <g transform="translate(14 8) scale(.72)">${bottle}${hand}</g>
                <path d="M8 26V8h18M74 8h18v18M92 74v18H74M26 92H8V74" fill="none" stroke="#1B6E2C" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>`;
        }
        const bin = (x, color) => html`<g transform="translate(${x} 48)">
            <path d="M2 8h24l-3 38H5z" fill=${color} stroke="#14201a" stroke-width="3" stroke-linejoin="round"/>
            <rect x="0" y="1" width="28" height="7" rx="2" fill=${color} stroke="#14201a" stroke-width="3"/>
        </g>`;
        return html`<svg viewBox="0 0 100 100" aria-hidden="true">
            ${bin(3, '#1456A0')}${bin(36, '#FFD100')}${bin(69, '#6D4324')}
            <path d="M42 6h16v18h10L50 44 32 24h10z" fill="#1B6E2C" stroke="#14201a" stroke-width="3" stroke-linejoin="round"/>
        </svg>`;
    }

    function StateIcon({ name }) {
        const { html } = window.htmPreact;
        const paths = {
            unsure: 'M36 38c0-18 28-18 28 0 0 12-14 12-14 24M50 76v2',
            offline: 'M14 42c20-18 52-18 72 0M28 56c13-11 31-11 44 0M50 72v1M18 16l64 70',
            busy: 'M28 14h44M28 86h44M32 14c0 22 36 28 36 36S32 64 32 86M68 14c0 22-36 28-36 36s36 14 36 36',
            failed: 'M28 28l44 44M72 28L28 72',
            limit: 'M50 14a36 36 0 1 0 .1 0M50 30v22l15 9',
            noCamera: 'M14 32h16l7-10h26l7 10h16v44H14zM50 42a12 12 0 1 0 .1 0M12 12l76 76'
        };
        return html`<svg class="state-icon" viewBox="0 0 100 100" aria-hidden="true">
            <path d=${paths[name]} fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
    }

    /* ---------- camera ---------- */

    function useCamera(videoRef, cameraId) {
        const { useState, useEffect } = window.htmPreact;
        const [status, setStatus] = useState('starting');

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
                setStatus('missing');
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
                    setStatus('ready');
                } catch (error) {
                    fail();
                } finally {
                    opening = false;
                }
            }

            open();
            // An unplugged camera does not always end its track.
            const watch = setInterval(() => {
                if (stream && stream.getVideoTracks()[0].readyState === 'ended') fail();
            }, 2000);
            return () => {
                stopped = true;
                clearTimeout(timer);
                clearInterval(watch);
                stop();
            };
        }, [cameraId]);

        return status;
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
                ${bin.id === target && html`<svg class="arrow" viewBox="0 0 100 100" aria-hidden="true">
                    <path d="M32 4h36v46h24L50 96 8 50h24z"/></svg>`}
                <span class="lid"></span>
                <span class="bin-name">${bin.name}</span>
            </li>`)}
        </ol>`;
    }

    function Message({ icon, title, text }) {
        const { html } = window.htmPreact;
        return html`<section class="panel message" role="status">
            <${StateIcon} name=${icon}/>
            <h1>${title}</h1>
            <p>${text}</p>
        </section>`;
    }

    function Answer({ result, language, entries, t }) {
        const { html } = window.htmPreact;
        const { item, here, others } = result;
        const name = here ? here.name : item.bin.name[language];
        const longest = Math.max(...name.split(/\s+/).map(word => word.length));
        return html`<section class="panel answer" role="status" style=${`--count:${entries}`}>
            <p class="item-name">${item.name}</p>
            ${!here && html`<p class="not-here">${t.notHere}</p>`}
            <p class="lead">${here ? t.putIn : t.takeTo}</p>
            <h1 class=${name.length > 24 || longest > 14 ? 'bin-title long' : 'bin-title'}
                style=${here ? '' : `background:${item.bin.color};color:${item.bin.textColor}`}>${name}</h1>
            <ul class="steps">
                ${item.bin.steps.slice(0, 3).map(step => html`<li>${step[language]}</li>`)}
            </ul>
            ${item.tip && html`<p class="tip">${item.tip}</p>`}
            ${others.length > 0 && html`<p class="also">${t.also}: ${others.map(o => `${o.name} → ${o.bin}`).join(' · ')}</p>`}
            <span class="countdown" style=${`animation-duration:${ANSWER_MS}ms`}></span>
        </section>`;
    }

    function Setup({ config, onSave, onCancel }) {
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
                    <label>${t.region}
                        <select name="region" value=${draft.region} onChange=${e => change({ region: e.target.value })}>
                            ${EasyBin.REGIONS.map(r => html`<option value=${r}>${REGION_LABELS[r]}</option>`)}
                        </select></label>
                    <label>${t.language}
                        <select name="language" value=${draft.language} onChange=${e => change({ language: e.target.value })}>
                            ${EasyBin.store.LANGUAGES.map(l => html`<option value=${l}>${LANGUAGE_LABELS[l]}</option>`)}
                        </select></label>
                    <label>${t.camera}
                        <select name="camera" value=${draft.cameraId} onChange=${e => change({ cameraId: e.target.value })}>
                            <option value="">${t.anyCamera}</option>
                            ${cameras.map((c, i) => html`<option value=${c.deviceId}>${c.label || `${t.camera} ${i + 1}`}</option>`)}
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
                <fieldset>
                    <legend>${t.bins}</legend>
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
        const camera = useCamera(videoRef, config.cameraId);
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
            setPhase({ name: 'looking' });
            try {
                const { items } = await EasyBin.scan(photo(video), {
                    region: current.region,
                    language: spoken,
                    endpoint: appConfig.SCAN_ENDPOINT,
                    model: appConfig.SCAN_MODEL
                });
                window.DailyLimit.record();
                if (id !== sequence.current) return;
                const known = items.filter(item => item.category !== 'unknown');
                setPhase(known.length ? { name: 'answer', items: known, id } : { name: 'unsure', id });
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
                    setSetupOpen(false);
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
            presenceRef.current.reset();
            setPhase({ name: 'idle' });
        };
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
        const background = result ? (result.here || { color: '#22282e', textColor: '#ffffff' }) : null;
        const canCheck = ['idle', 'hold', 'unsure', 'busy', 'failed'].includes(screen) && camera === 'ready';

        return html`<div class="station" data-screen=${screen}
                style=${background ? `--answer:${background.color};--answer-text:${background.textColor}` : ''}>
            <header class="top">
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
            <main>
                <div class="camera">
                    <video ref=${videoRef} autoplay muted playsinline aria-label=${t.preview}></video>
                    ${screen === 'hold' && html`<div class="holding" role="status">
                        <svg viewBox="0 0 120 120" aria-hidden="true">
                            <circle cx="60" cy="60" r="52" class="track"/>
                            <circle cx="60" cy="60" r="52" class="fill" pathLength="100" stroke-dasharray=${`${Math.round(hold * 100)} 100`}/>
                        </svg>
                        <h1>${t.hold}</h1>
                    </div>`}
                </div>
                ${screen === 'idle' && html`<section class="panel howto">
                    <h1>${t.title}</h1>
                    <p class="sub">${t.sub}</p>
                    <ol>
                        ${[t.step1, t.step2, t.step3].map((text, i) => html`<li>
                            <${StepPicture} step=${i + 1}/><span class="number">${i + 1}</span><span>${text}</span>
                        </li>`)}
                    </ol>
                </section>`}
                ${screen === 'looking' && html`<section class="panel message" role="status">
                    <span class="spinner" aria-hidden="true"></span><h1>${t.looking}</h1>
                </section>`}
                ${result && html`<${Answer} key=${phase.id} result=${result} language=${language} entries=${bins.length} t=${t}/>`}
                ${screen === 'unsure' && html`<${Message} icon="unsure" title=${t.unsure} text=${t.unsureText}/>`}
                ${screen === 'offline' && html`<${Message} icon="offline" title=${t.offline} text=${t.offlineText}/>`}
                ${screen === 'busy' && html`<${Message} icon="busy" title=${t.busy} text=${t.busyText}/>`}
                ${screen === 'failed' && html`<${Message} icon="failed" title=${t.failed} text=${t.failedText}/>`}
                ${screen === 'limit' && html`<${Message} icon="limit" title=${t.limit} text=${t.limitText}/>`}
                ${screen === 'noCamera' && html`<${Message} icon="noCamera" title=${t.noCamera} text=${t.noCameraText}/>`}
            </main>
            ${screen !== 'setup' && html`<footer class="bottom">
                <${BinRow} bins=${bins} target=${result && result.here ? result.here.id : null}/>
                ${(canCheck || screen === 'idle' || screen === 'hold') && html`<div class="controls">
                    <p class="notice">${t.notice}</p>
                    ${canCheck && html`<button type="button" class="check-button"
                        onClick=${event => { event.currentTarget.blur(); capture(); }}>${t.check}</button>`}
                </div>`}
            </footer>`}
            ${setupOpen && html`<${Setup} config=${config} onSave=${save} onCancel=${closeSetup}/>`}
        </div>`;
    }

    (EasyBin.layouts = EasyBin.layouts || {}).station = root => {
        const { html, render } = window.htmPreact;
        render(html`<${Station}/>`, root);
    };
})();
