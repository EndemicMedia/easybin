/** Station layout: a screen at a recycling point. People walk up and show an item. */
(function () {
    const EasyBin = (window.EasyBin = window.EasyBin || {});

    const FRAME = { width: 64, height: 48 };
    const SAMPLE_MS = 150;
    // An answer stays 8 to 14 s (quick.answerMs); the others go away after this long.
    const RETURN_MS = { unsure: 6000, busy: 8000, offline: 8000, failed: 6000, quick: 30000 };
    const AFTER_TOUCH_MS = 3000; // what is left at least once a finger is lifted
    const TOUCH_LIMIT_MS = 60000; // a lost "finger up" must not keep an answer for ever
    const PIN_IDLE_MS = 30000;
    // Where the corner marks are when they cannot be measured; as in style.css.
    const GUIDE = { left: .2, top: .09, width: .6, height: .82 };
    const LANGUAGE_RESET_MS = 60000;
    const CAMERA_RETRY_MS = 5000;
    const HOLD_SETUP_MS = 2000;
    const PATIENCE_MS = [8000, 18000]; // answers take 4 to 26 seconds
    const say = language => (key, values) => EasyBin.i18n.t(`station.${key}`, values, language);

    const { Icon, Logo, BinRow, binIcon } = EasyBin.pieces;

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
        icon: entry.base.icon,
        color: entry.color || entry.base.color,
        textColor: entry.color ? textOn(entry.color) : entry.base.textColor
    });

    function readConfig() {
        const settings = EasyBin.store.settings();
        const station = settings.station || {};
        return {
            region: settings.region, // main.js has checked it
            language: EasyBin.store.LANGUAGES.includes(settings.language) ? settings.language : 'en',
            bins: station.bins || {},
            autoCapture: station.autoCapture !== false,
            speak: station.speak === true,
            languages: Array.isArray(station.languages) ? station.languages : null,
            pin: station.pin && station.pin.hash ? station.pin : null,
            sensitivity: station.sensitivity || 'medium',
            cameraId: station.cameraId || ''
        };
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
                    const automatic = { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } };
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
                    const video = videoRef.current;
                    // Ready only once there is a picture to check.
                    const ready = () => { if (!stopped && stream === next) setCamera({ status: 'ready', stream: next }); };
                    video.addEventListener('loadeddata', ready, { once: true });
                    video.srcObject = stream;
                    video.play().catch(() => {});
                    if (videoReady(video)) ready();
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
    function draw(video, key, width, height, part) {
        const canvas = canvases[key] || (canvases[key] = document.createElement('canvas'));
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: key === 'small' });
        if (part) context.drawImage(video, part.x, part.y, part.width, part.height, 0, 0, width, height);
        else context.drawImage(video, 0, 0, width, height);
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

    // What lies inside the corner marks, in camera pixels. Nothing else leaves this device.
    function marked(video) {
        const view = video.getBoundingClientRect();
        const marks = document.querySelector('.station .guide');
        const box = marks && marks.getBoundingClientRect();
        const guide = box ? { x: box.left - view.left, y: box.top - view.top, width: box.width, height: box.height }
            : { x: view.width * GUIDE.left, y: view.height * GUIDE.top, width: view.width * GUIDE.width, height: view.height * GUIDE.height };
        return EasyBin.presence.cropRect({
            videoWidth: video.videoWidth, videoHeight: video.videoHeight, viewWidth: view.width, viewHeight: view.height, guide
        });
    }

    function photo(video) {
        const part = marked(video);
        const scale = Math.min(1, 768 / Math.max(part.width, part.height));
        const { canvas } = draw(video, 'photo', Math.round(part.width * scale), Math.round(part.height * scale), part);
        return canvas.toDataURL('image/jpeg', 0.8);
    }

    /* ---------- screens ---------- */

    // The panel never grows: long texts get smaller, the details before the title.
    const FITS = [[1, 1], [.9, 1], [.8, 1], [.8, .88], [.72, .78], [.64, .68], [.64, .68, true], [.56, .6, true]]; // "true" also takes space from the edges

    function Panel({ kind, look = '', fitKey, children, ...rest }) {
        const { html, useRef, useLayoutEffect } = window.htmPreact;
        const ref = useRef(null);
        useLayoutEffect(() => {
            const fit = () => {
                const el = ref.current;
                for (const [detail, title, tight = false] of FITS) {
                    el.style.setProperty('--detail', detail);
                    el.style.setProperty('--title', title);
                    el.toggleAttribute('data-tight', tight);
                    if (el.scrollHeight <= el.clientHeight + 1) break;
                }
            };
            fit();
            window.addEventListener('resize', fit);
            return () => window.removeEventListener('resize', fit);
        }, [fitKey]);
        return html`<section ref=${ref} class=${`panel ${kind}`} style=${look} ...${rest}>${children}</section>`;
    }

    /** The row of bins. A very long name makes all names a little smaller, instead of being cut off. */
    function Bins({ bins, target }) {
        const { html, useRef, useLayoutEffect } = window.htmPreact;
        const ref = useRef(null);
        useLayoutEffect(() => {
            const fit = () => {
                for (const scale of [1, .9, .82, .74, .66]) {
                    ref.current.style.setProperty('--bin-scale', scale);
                    if (![...ref.current.querySelectorAll('.bin')].some(bin => bin.scrollHeight > bin.clientHeight + 1)) break;
                }
            };
            fit();
            window.addEventListener('resize', fit);
            return () => window.removeEventListener('resize', fit);
        });
        return html`<div ref=${ref}><${BinRow} bins=${bins} target=${target}/></div>`;
    }

    function HowTo({ t, holding, button, choose }) {
        const { html } = window.htmPreact;
        return html`<${Panel} kind="howto" fitKey=${t('title')}>
            <h1>${t('title')}</h1>
            <p class="sub">${t('sub')}</p>
            <ol class=${holding ? 'at-step-2' : ''}>
                ${[['show', t('step1')], ['still', t('step2')], ['drop', t('step3')]].map(([icon, text]) => html`<li>
                    <${Icon} name=${icon}/><span>${text}</span>
                </li>`)}
            </ol>
            <div class="panel-buttons">${button}${choose}</div>
        <//>`;
    }

    function Message({ icon, title, text, button }) {
        const { html } = window.htmPreact;
        return html`<${Panel} kind="message" fitKey=${title + text}>
            <${Icon} name=${icon} className="icon state-icon"/>
            <h1>${title}</h1>
            <p>${text}</p>
            ${button}
        <//>`;
    }

    const QUICK_ICONS = { cardboard: 'paper', carton: 'packaging', wrapper: 'packaging' };

    /** Twelve common things to tap: no camera, no AI and nothing counted. */
    function Quick({ t, language, region, title, text, button, onPick, onBack }) {
        const { html } = window.htmPreact;
        const entries = EasyBin.quick.choices(region).map(id => EasyBin.ITEMS.find(entry => entry.id === id)).filter(Boolean);
        return html`<${Panel} kind="quick" fitKey=${`${language} ${title} ${Boolean(button)}`}>
            <h1>${title}</h1>
            ${text && html`<p class="sub">${text}</p>`}
            <ul class="choices">
                ${entries.map(entry => html`<li key=${entry.id}>
                    <button type="button" data-item=${entry.id} onClick=${() => onPick(entry)}>
                        <${Icon} name=${QUICK_ICONS[entry.category] || entry.category}/><span>${EasyBin.itemWords(entry.id, language).name}</span>
                    </button>
                </li>`)}
            </ul>
            ${(button || onBack) && html`<div class="panel-buttons">${button}
                ${onBack && html`<button type="button" class="second-button" onClick=${onBack}>${t('back')}</button>`}</div>`}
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
        return html`<${Message} icon="looking" title=${t('taken')} text=${[t('takenText'), t('stillLooking'), t('longLooking')][stage]}/>`;
    }

    // Everything the answer says, as one text: for its length and for reading it aloud.
    function spoken({ item, name, here, steps, tips, danger, others }, t) {
        const lead = item.bin.ask ? '' : here ? t('putIn') : t('takeTo');
        return [item.name, `${lead} ${name}`, ...steps, ...tips,
            ...danger.flatMap(other => [t('alsoDanger'), `${other.name}: ${other.bin}`, ...other.warnings]),
            ...others.map(other => `${other.name}: ${other.bin}`)]
            .map(part => part.trim().replace(/[.:]$/, '')).filter(Boolean).join('. ');
    }

    function Answer({ result, language, t, ms, paused }) {
        const { html } = window.htmPreact;
        const { item, here, name, steps, tips, printed, danger, others } = result;
        const longest = Math.max(...name.split(/[\s-]+/).map(word => word.length));
        const look = here || { color: item.bin.color, textColor: item.bin.textColor };
        return html`<${Panel} kind=${here ? 'answer' : 'answer elsewhere'} fitKey=${`${language} ${name} ${item.name}`}
                look=${`--answer:${look.color};--answer-text:${look.textColor};--longest:${longest}`}>
            ${!here && !item.bin.ask && html`<p class="not-here">${t('notHere')}</p>`}
            <div class="where">
                <${Icon} name=${binIcon(item.bin)}/>
                ${!item.bin.ask && html`<p class="lead">${here ? t('putIn') : t('takeTo')}</p>`}
            </div>
            <h1 class="bin-title">${name}</h1>
            ${printed.length > 0 && html`<p class="printed">${t('onBin', { name: '' })}${printed.map(([code, text], i) => html`${i ? ' / ' : ''}<bdi lang=${code}>${text}</bdi>`)}</p>`}
            <ul class="steps">
                ${steps.map(step => html`<li>${step}</li>`)}
            </ul>
            ${tips.map(tip => html`<p class="tip">${tip}</p>`)}
            ${danger.length > 0 && html`<div class="danger">
                <h2>${t('alsoDanger')}</h2>
                ${danger.map(other => html`<p><b>${other.name} → ${other.bin}</b> ${other.warnings.join(' ')}</p>`)}
            </div>`}
            ${others.length > 0 && html`<p class="also">${t('also')}: ${others.map(o => `${o.name} → ${o.bin}`).join(', ')}</p>`}
            <span class=${paused ? 'countdown paused' : 'countdown'} style=${`animation-duration:${ms}ms`}></span>
        <//>`;
    }

    // What can do harm in a household bin: shown first and never only as a side note.
    const dangerous = item => EasyBin.packs.DANGEROUS.includes(item.category)
        || (['cleaner', 'aerosol'].includes(item.kind) && item.dirty !== false && item.category !== 'unknown');

    /** What the answer shows, in one language, for the bins of this station. */
    function answerFor(items, { bins, language, region, t }) {
        const at = item => bins.find(bin => bin.id === item.bin.id) || null;
        const binName = item => (at(item) ? at(item).name : item.bin.ask ? item.bin.name[language] : `${item.bin.name[language]} (${t('notHere')})`);
        const advice = item => {
            const dirt = EasyBin.dirtCheck(item, region);
            const note = item.names && item.note && EasyBin.itemWords(item.itemId, language).note;
            return [dirt && dirt.advice[language], note].filter(Boolean);
        };
        const named = items.map(item => (item.names ? { ...item, name: EasyBin.itemWords(item.itemId, language).name } : item));
        const [item, ...rest] = named.sort((a, b) => dangerous(b) - dangerous(a));
        const here = at(item);
        const others = rest.filter(dangerous);
        // With more than one dangerous thing, each keeps only what matters most, so that all can be read.
        const count = others.length ? 1 : 3;
        return {
            item,
            here,
            name: here ? here.name : item.bin.name[language],
            printed: Object.entries(item.bin.printed || {}).filter(([code]) => code !== language),
            steps: item.bin.steps.slice(0, count).map(step => step[language]),
            tips: advice(item),
            danger: others.map(other => ({
                // "Never in a household bin" says it; "not here" would only make the text longer.
                name: other.name, bin: at(other) ? at(other).name : other.bin.name[language], warnings: [other.bin.steps[0] && other.bin.steps[0][language], ...advice(other)].filter(Boolean)
            })),
            others: rest.filter(other => !dangerous(other)).map(other => ({ name: other.name, bin: binName(other) }))
        };
    }

    /** Asks for the PIN before the operator screen opens or the station is left. */
    function PinGate({ pin, t, onPass, onCancel }) {
        const { html, useState, useEffect, useRef } = window.htmPreact;
        const { quick, store } = EasyBin;
        const [value, setValue] = useState('');
        const [wrong, setWrong] = useState(false);
        const [now, setNow] = useState(Date.now());
        const checking = useRef(false);
        const input = useRef(null);
        const wait = quick.waitSeconds(store.settings().pinLock, now);

        useEffect(() => input.current.focus(), []);
        useEffect(() => {
            if (!wait) return undefined;
            const timer = setTimeout(() => setNow(Date.now()), 500);
            return () => clearTimeout(timer);
        }, [wait, now]);
        // Nobody there any more: back to the station.
        useEffect(() => {
            const timer = setTimeout(onCancel, PIN_IDLE_MS + wait * 1000);
            return () => clearTimeout(timer);
        }, [value, wrong]);

        const type = next => { setValue(next.replace(/\D/g, '').slice(0, 8)); setWrong(false); };
        const submit = async event => {
            event.preventDefault();
            if (checking.current || quick.waitSeconds(store.settings().pinLock, Date.now()) || value.length < 4) return;
            checking.current = true;
            const right = await quick.checkPin(value, pin);
            checking.current = false;
            store.save({ pinLock: right ? undefined : quick.wrongTry(store.settings().pinLock, Date.now()) });
            setValue('');
            setNow(Date.now());
            if (right) onPass();
            else setWrong(true);
        };

        return html`<form class="gate" role="dialog" aria-modal="true" aria-labelledby="gate-title" onSubmit=${submit}
                onKeyDown=${e => { if (e.repeat && e.key === 'Enter') e.preventDefault(); }}>
            <div class="gate-box">
                <h1 id="gate-title">${t('pinTitle')}</h1>
                <input ref=${input} type="password" inputmode="none" autocomplete="off" maxlength="8" aria-labelledby="gate-title"
                    value=${value} onInput=${e => type(e.target.value)}/>
                <p class="gate-note" role="alert">${wait ? t('pinWait', { n: wait }) : wrong ? t('pinWrong') : ''}</p>
                <div class="keypad">
                    ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => html`<button type="button" onClick=${() => type(value + d)}>${d}</button>`)}
                    <button type="button" class="word" onClick=${() => type(value.slice(0, -1))}>${t('pinDelete')}</button>
                    <button type="button" onClick=${() => type(`${value}0`)}>0</button>
                    <button type="submit" class="word primary" disabled=${wait > 0 || value.length < 4}>${t('ok')}</button>
                </div>
                <button type="button" class="cancel" onClick=${onCancel}>${t('cancel')}</button>
            </div>
        </form>`;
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

    function Setup({ config, stream, linked, countryList, inert, onCamera, onSave, onCancel, onLeave }) {
        const { html, useState, useEffect } = window.htmPreact;
        const [draft, setDraft] = useState(config);
        const [cameras, setCameras] = useState([]);
        const [pin, setPin] = useState('');
        const [removePin, setRemovePin] = useState(false);
        const [notice, setNotice] = useState('');
        const [link, setLink] = useState('');
        const t = say(config.language);
        const { quick } = EasyBin;
        const shipped = EasyBin.store.LANGUAGES;
        const local = (countryList.find(country => country.id === draft.region) || {}).localLanguages;
        const buttons = quick.languageButtons({ chosen: draft.languages, local, shipped, language: draft.language });
        const badPin = pin !== '' && !quick.PIN.test(pin);
        const entries = binEntries(draft, draft.region);
        const countries = EasyBin.packs.ids().map(id => [id, EasyBin.i18n.countryName(id, config.language)])
            .sort(([, a], [, b]) => a.localeCompare(b, config.language));
        const change = changes => setDraft(current => ({ ...current, ...changes }));

        useEffect(() => {
            const list = navigator.mediaDevices && navigator.mediaDevices.enumerateDevices
                ? navigator.mediaDevices.enumerateDevices() : Promise.resolve([]);
            list.then(devices => setCameras(devices.filter(d => d.kind === 'videoinput' && d.deviceId))).catch(() => {});
        }, []);

        // Settings from a link are only shown here; nothing changes until Save.
        useEffect(() => {
            if (!linked) return;
            const read = quick.decodeSetup(linked, { regions: EasyBin.packs.ids(), languages: shipped });
            if (!read) {
                setNotice(t('linkBad'));
                return;
            }
            const { bins, ...changes } = read;
            EasyBin.packs.load(read.region, shipped).then(() => {
                const ids = EasyBin.binsFor(read.region).map(bin => bin.id);
                setDraft(current => ({ ...current, ...changes, bins: { ...current.bins, [read.region]: quick.cleanBins(bins, ids) } }));
                setNotice(t('linkIn'));
            }, () => setNotice(t('linkBad')));
        }, [linked]);

        const copyLink = () => {
            const url = `${location.origin}${location.pathname}?mode=station&setup=1#setup=${quick.encodeSetup(draft)}`;
            const manual = () => { setNotice(t('copyManual')); setLink(url); };
            if (!navigator.clipboard) manual();
            else navigator.clipboard.writeText(url).then(() => { setNotice(t('copied')); setLink(url); }, manual);
        };
        const toggleLanguage = (code, on) => change({ languages: on ? [...buttons, code] : buttons.filter(l => l !== code) });

        // The rules of another country are read first; without them nothing changes.
        const pickRegion = region => EasyBin.packs.load(region, EasyBin.store.LANGUAGES)
            .then(() => change({ region }), error => { console.warn(error.message); change({}); });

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

        return html`<form class="setup" role="dialog" aria-labelledby="setup-title" inert=${inert}
                onSubmit=${event => { event.preventDefault(); if (enabled.length && !badPin) onSave(draft, { pin, removePin }); }}
                onKeyDown=${e => { if (e.repeat && e.key === 'Enter') e.preventDefault(); }}>
            <header><h1 id="setup-title">${t('setup')}</h1></header>
            <div class="setup-body">
                <div class="fields">
                    ${notice && html`<p class="link-note" role="status">${notice}</p>`}
                    ${link && html`<input type="text" class="link" readonly value=${link} aria-label=${t('copy')} onFocus=${e => e.target.select()}/>`}
                    <${Preview} stream=${stream} label=${t('preview')}/>
                    <label>${t('camera')}
                        <select name="camera" value=${draft.cameraId} onChange=${e => { change({ cameraId: e.target.value }); onCamera(e.target.value); }}>
                            <option value="">${t('anyCamera')}</option>
                            ${cameras.map((c, i) => html`<option value=${c.deviceId}>${c.label || `${t('camera')} ${i + 1}`}</option>`)}
                        </select></label>
                    <label>${t('region')}
                        <select name="region" value=${draft.region} onChange=${e => pickRegion(e.target.value)}>
                            ${countries.map(([id, label]) => html`<option value=${id}>${label}</option>`)}
                        </select></label>
                    <p>${EasyBin.i18n.t(`rules.level_${EasyBin.packs.about(draft.region).level}`, {}, config.language)}</p>
                    <label>${t('language')}
                        <select name="language" value=${draft.language} onChange=${e => change({ language: e.target.value })}>
                            ${shipped.map(l => html`<option value=${l}>${EasyBin.i18n.LANGUAGES[l]}</option>`)}
                        </select></label>
                    <div class="language-choice" role="group" aria-labelledby="setup-buttons">
                        <p id="setup-buttons">${t('buttons')}</p>
                        ${shipped.map(l => html`<label class="check"><input type="checkbox" name="languages" value=${l} checked=${buttons.includes(l)}
                            disabled=${l === draft.language || (!buttons.includes(l) && buttons.length >= quick.MAX_LANGUAGES)}
                            onChange=${e => toggleLanguage(l, e.target.checked)}/> ${EasyBin.i18n.LANGUAGES[l]}</label>`)}
                    </div>
                    <label class="check"><input type="checkbox" name="speak" checked=${draft.speak}
                        onChange=${e => change({ speak: e.target.checked })}/> ${t('speak')}</label>
                    <label class="check"><input type="checkbox" name="auto" checked=${draft.autoCapture}
                        onChange=${e => change({ autoCapture: e.target.checked })}/> ${t('auto')}</label>
                    <label>${t('sensitivity')}
                        <select name="sensitivity" value=${draft.sensitivity} disabled=${!draft.autoCapture}
                                onChange=${e => change({ sensitivity: e.target.value })}>
                            ${['low', 'medium', 'high'].map(s => html`<option value=${s}>${t(s)}</option>`)}
                        </select></label>
                    ${quick.canLock() && html`<div class="pin">
                        <label>${t('pin')}
                            <input type="password" name="pin" inputmode="numeric" autocomplete="new-password" maxlength="8" value=${pin}
                                disabled=${removePin} aria-describedby="pin-help" onInput=${e => setPin(e.target.value)}/></label>
                        ${config.pin && html`<p>${t('pinSet')}</p>
                            <label class="check"><input type="checkbox" name="removePin" checked=${removePin}
                                onChange=${e => { setRemovePin(e.target.checked); setPin(''); }}/> ${t('pinRemove')}</label>`}
                        ${badPin && html`<p class="need" role="alert">${t('pinBad')}</p>`}
                        <p id="pin-help">${t('pinHelp')}</p>
                    </div>`}
                    <p>${t('keys')}</p>
                    <button type="button" class="secondary" onClick=${copyLink}>${t('copy')}</button>
                    <button type="button" class="secondary" onClick=${fullscreen}>${t('fullscreen')}</button>
                    <button type="button" class="secondary" onClick=${onLeave}>${t('leave')}</button>
                </div>
                <fieldset aria-labelledby="setup-bins">
                    <h2 id="setup-bins">${t('bins')}</h2>
                    <p>${t('binsHelp')}</p>
                    <ul class="bin-editor">
                        ${entries.map((entry, i) => {
                            const look = styled(entry, draft.language);
                            return html`<li key=${entry.id} data-bin=${entry.id}>
                                <label class="check"><input type="checkbox" checked=${entry.enabled}
                                    onChange=${e => edit(i, { enabled: e.target.checked })}/> ${t('use')}</label>
                                <input type="color" aria-label=${`${t('colour')}: ${look.name}`} value=${look.color.toLowerCase()}
                                    onInput=${e => edit(i, { color: e.target.value })}/>
                                <input type="text" maxlength="40" aria-label=${`${t('name')}: ${entry.base.name[draft.language]}`}
                                    placeholder=${entry.base.name[draft.language]} value=${entry.name || ''}
                                    onInput=${e => edit(i, { name: e.target.value })}/>
                                <button type="button" class="move" data-move="left" aria-label=${`${t('left')}: ${look.name}`} disabled=${i === 0} onClick=${() => move(i, -1)}>↑</button>
                                <button type="button" class="move" data-move="right" aria-label=${`${t('right')}: ${look.name}`} disabled=${i === entries.length - 1} onClick=${() => move(i, 1)}>↓</button>
                            </li>`;
                        })}
                    </ul>
                </fieldset>
            </div>
            <footer>
                <${BinRow} bins=${enabled}/>
                ${!enabled.length && html`<p class="need" role="alert">${t('needBin')}</p>`}
                <div class="actions">
                    <button type="button" class="secondary" onClick=${onCancel}>${t('cancel')}</button>
                    <button type="submit" class="primary" disabled=${!enabled.length || badPin}>${t('save')}</button>
                </div>
            </footer>
        </form>`;
    }

    /* ---------- app ---------- */

    function Station() {
        const { html, useState, useEffect, useRef } = window.htmPreact;
        const appConfig = window.AppConfig || {};
        const limitReached = () => !window.Upgrade.activeKey() && window.DailyLimit.reached(appConfig.FREE_SCANS_PER_DAY);
        const [config, setConfig] = useState(readConfig);
        const [language, setLanguage] = useState(config.language);
        // The names of the common things in this language; English ones show until they are here, and if they never come.
        const [, setNamesRead] = useState(0);
        useEffect(() => { EasyBin.loadSearchNames(language).then(() => setNamesRead(n => n + 1), () => {}); }, [language]);
        const [phase, setPhase] = useState({ name: 'idle' });
        const [hold, setHold] = useState(0);
        // ?setup=1 and a setup link open the operator screen, behind the PIN if there is one.
        const fromAddress = () => new URLSearchParams(location.search).get('setup') === '1';
        const [setupOpen, setSetupOpen] = useState(() => fromAddress() && !config.pin);
        const [gate, setGate] = useState(() => (fromAddress() && config.pin ? 'setup' : null));
        const linked = useRef((location.hash.match(/^#setup=(.+)$/) || [])[1] || null);
        const [countryList, setCountryList] = useState([]);
        const [touched, setTouched] = useState(false);
        const voiceRef = useRef(null);
        if (!voiceRef.current) voiceRef.current = EasyBin.createVoice();
        const voice = voiceRef.current;
        if (voice.isEnabled() !== config.speak) voice.setEnabled(config.speak);
        const [online, setOnline] = useState(navigator.onLine !== false);
        const [limited, setLimited] = useState(() => limitReached());
        const videoRef = useRef(null);
        const serverLimitUntil = useRef(0);
        const sequence = useRef(0);
        const holdTimer = useRef(null);
        const [previewId, setPreviewId] = useState(null); // the camera being tried in setup
        const { status: camera, stream } = useCamera(videoRef, previewId === null ? config.cameraId : previewId);
        const presenceRef = useRef(null);
        if (!presenceRef.current) presenceRef.current = EasyBin.presence.createPresence({ sensitivity: config.sensitivity });
        const t = say(language);

        const screen = gate ? 'pin'
            : setupOpen ? 'setup'
            : phase.name === 'answer' || phase.name === 'unsure' ? phase.name
            : limited ? 'limit'
            : !online ? 'offline'
            : camera === 'missing' ? 'noCamera'
            : phase.name === 'quick' ? 'quick'
            : phase.name === 'idle' && hold > 0 ? 'hold'
            : phase.name;

        // The sampling loop and the key handler live longer than one render.
        const live = useRef({});

        async function capture() {
            const video = videoRef.current;
            const { screen: now, language: spoken, config: current } = live.current;
            if (live.current.looking || ['pin', 'setup', 'quick', 'answer', 'limit', 'offline', 'noCamera'].includes(now) || !videoReady(video)) return;
            if (limitReached()) {
                setLimited(true);
                return;
            }
            live.current.looking = true;
            const id = ++sequence.current;
            presenceRef.current.captured(performance.now());
            setHold(0);
            const picture = photo(video);
            voice.unlock();
            setPhase({ name: 'looking', id, picture });
            try {
                const { items } = await EasyBin.scan(picture, {
                    region: current.region,
                    language: spoken,
                    endpoint: appConfig.SCAN_ENDPOINT,
                    model: appConfig.SCAN_MODEL,
                    licenseKey: window.Upgrade.activeKey() || undefined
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
                if (document.hidden || ['pin', 'setup', 'quick'].includes(now) || !current.autoCapture || now === 'noCamera' || !videoReady(video) || !cameraLive(video)) {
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

        useEffect(() => {
            EasyBin.packs.list().then(setCountryList, error => console.warn(error.message));
        }, []);

        const bins = binEntries(config, config.region).filter(entry => entry.enabled).map(entry => styled(entry, language));
        const result = screen === 'answer' ? answerFor(phase.items, { bins, language, region: config.region, t }) : null;
        const speech = result ? spoken(result, t) : '';
        const answerTime = result ? EasyBin.quick.answerMs(speech.length) : 0;

        // Every result goes away by itself, but not while somebody touches the screen.
        const duration = phase.name === 'answer' ? answerTime : RETURN_MS[phase.name];
        const remaining = useRef(0);
        useEffect(() => {
            remaining.current = duration || 0;
        }, [phase]);
        useEffect(() => {
            if (!duration || touched) return undefined;
            const started = Date.now();
            const timer = setTimeout(() => setPhase({ name: 'idle' }), remaining.current);
            return () => {
                clearTimeout(timer);
                remaining.current = Math.max(AFTER_TOUCH_MS, remaining.current - (Date.now() - started));
            };
        }, [phase, touched]);

        // Listening from the start: a tap can be over before anything reacts to it.
        useEffect(() => {
            const lift = () => setTouched(false);
            window.addEventListener('pointerup', lift);
            window.addEventListener('pointercancel', lift);
            window.addEventListener('keyup', lift);
            return () => {
                window.removeEventListener('keyup', lift);
                window.removeEventListener('pointerup', lift);
                window.removeEventListener('pointercancel', lift);
            };
        }, []);
        useEffect(() => {
            if (!touched) return undefined;
            const limit = setTimeout(() => setTouched(false), TOUCH_LIMIT_MS);
            return () => clearTimeout(limit);
        }, [touched]);

        // Read aloud, if the operator switched it on and there is a voice for this language.
        live.current.speech = speech;
        useEffect(() => {
            if (!speech) return undefined;
            voice.waitForVoices().then(() => {
                if (live.current.speech === speech) voice.speak(speech, language);
            });
            return () => voice.stop();
        }, [speech]);

        // The next visitor gets the station's own language again.
        useEffect(() => {
            if (language === config.language || phase.name !== 'idle') return undefined;
            const timer = setTimeout(() => setLanguage(config.language), LANGUAGE_RESET_MS);
            return () => clearTimeout(timer);
        }, [language, config.language, phase.name]);

        useEffect(() => {
            EasyBin.i18n.apply(document.documentElement, language);
        }, [language]);

        useEffect(() => {
            const connection = () => setOnline(navigator.onLine !== false);
            const limit = () => setLimited(limitReached()
                || Date.now() < serverLimitUntil.current);
            const key = event => {
                if (event.key === 'Escape' && ['pin', 'setup'].includes(live.current.screen)) {
                    live.current.escape();
                    return;
                }
                if (event.key === 'F2' && !['pin', 'setup'].includes(live.current.screen)) {
                    event.preventDefault();
                    live.current.openSetup();
                    return;
                }
                if ((event.key !== ' ' && event.key !== 'Enter') || event.repeat) return;
                if (event.target.closest && event.target.closest('button, input, select, form')) return;
                event.preventDefault();
                // Holding the key keeps an answer on screen, like a finger on it.
                if (['answer', 'busy', 'offline'].includes(live.current.screen)) setTouched(true);
                else live.current.capture();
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

        const openSetup = () => {
            clearTimeout(holdTimer.current);
            if (config.pin) setGate('setup');
            else setSetupOpen(true);
        };
        const pressLogo = () => {
            clearTimeout(holdTimer.current);
            holdTimer.current = setTimeout(() => live.current.openSetup(), HOLD_SETUP_MS);
        };
        const releaseLogo = () => clearTimeout(holdTimer.current);
        const holdKey = event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            if (!event.repeat) pressLogo();
        };

        const closeSetup = () => {
            // A reload must not show the operator screen to the public.
            history.replaceState(null, '', `${location.pathname}?mode=station`);
            linked.current = null;
            setGate(null);
            setSetupOpen(false);
            setPreviewId(null);
            presenceRef.current.reset();
            setPhase({ name: 'idle' });
        };
        // The PIN question over an open setup (leaving) goes back to the setup.
        const cancelGate = () => (gate === 'leave' ? setGate(null) : closeSetup());
        const passGate = () => {
            if (gate === 'leave') {
                EasyBin.mode.select('auto');
                return;
            }
            setGate(null);
            setSetupOpen(true);
        };
        live.current.escape = gate ? cancelGate : closeSetup;
        live.current.openSetup = openSetup;
        const save = async (draft, { pin, removePin }) => {
            const { region, language: preferred, languages: buttons, bins: saved, autoCapture, sensitivity, cameraId, speak } = draft;
            const locked = removePin ? null : pin ? await EasyBin.quick.makePin(pin) : config.pin;
            // Kept as the mode of this browser: the installed app starts without ?mode=station.
            EasyBin.store.save({
                mode: 'station', region, language: preferred,
                station: { bins: saved, autoCapture, sensitivity, cameraId, speak, ...(buttons ? { languages: buttons } : {}), ...(locked ? { pin: locked } : {}) }
            });
            sequence.current++;
            live.current.looking = false;
            setConfig(readConfig());
            setLanguage(preferred);
            closeSetup();
        };
        const leaveStation = () => (config.pin ? setGate('leave') : EasyBin.mode.select('auto'));

        // A tap on one of the common things: answered here, without the camera or the AI.
        const pick = entry => {
            voice.unlock();
            const item = EasyBin.quick.asItem(entry, language);
            presenceRef.current.captured(performance.now());
            sequence.current++;
            live.current.looking = false;
            setPhase({ name: 'answer', items: [{ ...item, bin: EasyBin.binFor(item, config.region) }], id: sequence.current });
        };

        const local = (countryList.find(country => country.id === config.region) || {}).localLanguages;
        const languages = EasyBin.quick.languageButtons({
            chosen: config.languages, local, shipped: EasyBin.store.LANGUAGES, language: config.language
        });

        const canCheck = ['idle', 'hold', 'unsure', 'busy', 'failed'].includes(screen);
        // The picture that is judged replaces the live camera until the answer goes away.
        const picture = screen === 'looking' || screen === 'answer' ? phase.picture : null;
        const messages = {
            unsure: [t('unsure'), t('unsureText')],
            offline: [t('offline'), t('offlineText')],
            busy: [t('busy'), t('busyText')],
            failed: [t('failed'), t('failedText')],
            limit: [t('limit'), t('limitText')],
            noCamera: [t('noCamera'), t('noCameraText')]
        };
        const grid = ['quick', 'limit', 'offline', 'noCamera', 'busy'].includes(screen);
        const choose = html`<button type="button" class="second-button" onClick=${event => { event.currentTarget.blur(); setPhase({ name: 'quick' }); }}>${t('choose')}</button>`;
        const button = canCheck && html`<button type="button" class="check-button" disabled=${camera !== 'ready'}
            onClick=${event => { event.currentTarget.blur(); capture(); }}>${t('check')}</button>`;

        return html`<div class="station" data-screen=${screen} onPointerDown=${() => ['answer', 'quick', 'busy', 'offline'].includes(screen) && setTouched(true)}>
            <header class="top" inert=${setupOpen || Boolean(gate)}>
                <button type="button" class="brand" data-testid="logo" aria-label=${t('logo')} onPointerDown=${pressLogo} onPointerUp=${releaseLogo}
                        onPointerLeave=${releaseLogo} onPointerCancel=${releaseLogo} onContextMenu=${e => e.preventDefault()}
                        onKeyDown=${holdKey} onKeyUp=${releaseLogo} onBlur=${releaseLogo}>
                    <${Logo}/><span>EasyBin</span>
                </button>
                <nav class="languages" aria-label=${EasyBin.i18n.t('phone.language', {}, language)}>
                    ${languages.map(code => html`<button type="button" lang=${code} data-lang=${code}
                        aria-pressed=${code === language ? 'true' : 'false'}
                        onClick=${event => { setLanguage(code); event.currentTarget.blur(); }}>${EasyBin.i18n.LANGUAGES[code]}</button>`)}
                </nav>
            </header>
            <main inert=${setupOpen || Boolean(gate)}>
                <div class="camera">
                    <video ref=${videoRef} autoplay muted playsinline aria-label=${t('preview')}></video>
                    ${screen === 'noCamera' && html`<div class="no-picture"><${Icon} name="noCamera"/></div>`}
                    ${picture && html`<img class="frozen" src=${picture} alt=${t('taken')}/>`}
                    ${canCheck && html`<svg class="guide" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <path d="M1 13V1h9M90 1h9v12M99 87v12h-9M10 99H1V87"/></svg>`}
                    ${screen === 'hold' && html`<div class="plate" role="status">
                        <h2>${t('hold')}</h2>
                        <span class="bar"><span style=${`transform:scaleX(${hold.toFixed(2)})`}></span></span>
                    </div>`}
                    ${screen === 'looking' && html`<div class="plate" role="status">
                        <h2>${t('looking')}</h2>
                        <span class="bar"><span class="waiting"></span></span>
                    </div>`}
                    ${result && html`<p class="plate item-name">${result.item.name}</p>`}
                </div>
                ${(screen === 'idle' || screen === 'hold') && html`<${HowTo} t=${t} holding=${screen === 'hold'} button=${button} choose=${choose}/>`}
                ${screen === 'looking' && html`<${Looking} key=${phase.id} t=${t}/>`}
                ${result && html`<${Answer} key=${phase.id} result=${result} language=${language} t=${t} ms=${answerTime} paused=${touched}/>`}
                ${grid && html`<${Quick} key=${screen} t=${t} language=${language} region=${config.region} onPick=${pick}
                    title=${screen === 'quick' ? t('quickTitle') : messages[screen][0]} text=${screen === 'quick' ? '' : messages[screen][1]}
                    button=${button} onBack=${screen === 'quick' ? () => setPhase({ name: 'idle' }) : null}/>`}
                ${messages[screen] && !grid && html`<${Message} key=${screen} icon=${screen} title=${messages[screen][0]} text=${messages[screen][1]} button=${button}/>`}
            </main>
            <p class="sr" role="status">${result ? speech : screen === 'looking' ? t('taken') : screen === 'quick' ? t('quickTitle')
                : messages[screen] ? messages[screen].join('. ') : ''}</p>
            ${screen !== 'setup' && html`<footer class="bottom">
                <p class="notice">${canCheck || screen === 'looking' ? t('notice') : ''}</p>
                <${Bins} bins=${bins} target=${result && result.here ? result.here.id : null}/>
            </footer>`}
            ${setupOpen && html`<${Setup} config=${config} stream=${stream} linked=${linked.current} countryList=${countryList} inert=${Boolean(gate)}
                onCamera=${setPreviewId} onSave=${save} onCancel=${closeSetup} onLeave=${leaveStation}/>`}
            ${gate && html`<${PinGate} pin=${config.pin} t=${say(config.language)} onPass=${passGate} onCancel=${cancelGate}/>`}
        </div>`;
    }

    (EasyBin.layouts = EasyBin.layouts || {}).station = root => {
        const { html, render } = window.htmPreact;
        render(html`<${Station}/>`, root);
    };
})();
