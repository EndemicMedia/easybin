/**
 * Decides when the station takes a picture by itself. Pure logic on small
 * grayscale frames: no DOM, no timers, the caller passes the time.
 *
 * learning -> empty -> holding -> (capture once) -> waiting -> empty
 *
 * After a capture nothing more is captured until the scene is empty again. A
 * scene that stays different (a moved chair, a bag left behind) is adopted as
 * the new empty scene, without another picture.
 */
(function () {
    // Share of pixels that must differ from the empty scene to count as "something is there".
    const SENSITIVITY = Object.freeze({ low: 0.09, medium: 0.045, high: 0.025 });

    const DEFAULTS = {
        holdMs: 1200, // the item must be still this long
        learnMs: 1000, // a still scene this long becomes the first empty scene
        leaveMs: 400, // the scene must look empty this long before the next picture
        adoptMs: 8000, // a changed scene that is still this long is the new empty scene
        giveUpMs: 30000, // the same for a changed scene that never holds still
        keepMs: 30000, // an empty scene this old is remembered after it is replaced
        backgroundMs: 3000, // how slowly the empty scene follows light changes
        pixelStep: 28, // grey levels that count as different from the empty scene
        motionStep: 18, // grey levels that count as movement
        motionShare: 0.02,
        driftShare: 0.05,
        sensitivity: 'medium'
    };

    const histogram = new Int32Array(511);

    // Share of pixels that differ, ignoring an overall brightness shift (auto exposure, clouds).
    function changedShare(a, b, step) {
        const n = a.length;
        histogram.fill(0);
        for (let i = 0; i < n; i++) histogram[Math.round(a[i] - b[i]) + 255]++;
        let median = -255;
        for (let seen = 0; median < 255; median++) {
            seen += histogram[median + 255];
            if (seen * 2 >= n) break;
        }
        // Limited, so that something covering the whole picture is not mistaken for a light change.
        const shift = Math.max(-40, Math.min(40, median));
        let changed = 0;
        for (let i = 0; i < n; i++) if (Math.abs(a[i] - b[i] - shift) > step) changed++;
        return changed / n;
    }

    function createPresence(options = {}) {
        const config = { ...DEFAULTS, ...options };
        const enter = SENSITIVITY[config.sensitivity] || SENSITIVITY.medium;
        const leave = enter * 0.6;
        let state, background, previousBackground, backgroundSince, last, lastTime;
        let anchor, stillSince, stateSince, emptySince;

        function reset() {
            state = 'learning';
            background = previousBackground = last = anchor = null;
            stillSince = stateSince = emptySince = lastTime = null;
        }

        function go(next, frame, now) {
            state = next;
            anchor = Float32Array.from(frame);
            stillSince = stateSince = now;
            emptySince = null;
        }

        function adopt(frame, now) {
            previousBackground = background;
            background = Float32Array.from(frame);
            backgroundSince = now;
            go('empty', frame, now);
        }

        const moves = frame => !last
            || changedShare(frame, last, config.motionStep) > config.motionShare
            || changedShare(frame, anchor, config.motionStep) > config.driftShare;

        const result = (progress = 0, capture = false) => ({ state, progress, capture });

        function learn(frame, now) {
            if (stateSince === null) stateSince = now;
            if (!anchor || moves(frame)) {
                anchor = Float32Array.from(frame);
                stillSince = now;
            }
            if (now - stillSince >= config.learnMs || now - stateSince >= config.giveUpMs) {
                background = Float32Array.from(frame);
                backgroundSince = now;
                go('empty', frame, now);
            }
            return result();
        }

        function step(frame, now, armed) {
            if (state === 'learning') return learn(frame, now);
            const changed = changedShare(frame, background, config.pixelStep);

            // Back to an earlier empty scene, for example after a held item was adopted.
            if (changed >= leave && previousBackground
                && changedShare(frame, previousBackground, config.pixelStep) < leave) {
                const replaced = now - backgroundSince > config.keepMs ? background : null;
                background = previousBackground;
                previousBackground = replaced;
                backgroundSince = now;
                go('empty', frame, now);
                return result();
            }

            if (state === 'empty') {
                if (changed >= enter) {
                    go('holding', frame, now);
                } else {
                    const a = 1 - Math.exp(-Math.min(1000, now - (lastTime ?? now)) / config.backgroundMs);
                    for (let i = 0; i < background.length; i++) background[i] += (frame[i] - background[i]) * a;
                }
                return result();
            }

            if (state === 'holding') {
                if (changed < leave) {
                    go('empty', frame, now);
                    return result();
                }
                if (!armed) stateSince = now;
                if (!armed || moves(frame)) {
                    anchor = Float32Array.from(frame);
                    stillSince = now;
                }
                const progress = Math.min(1, (now - stillSince) / config.holdMs);
                if (progress >= 1) {
                    go('waiting', frame, now);
                    return result(1, true);
                }
                if (armed && now - stateSince >= config.giveUpMs) adopt(frame, now);
                return result(state === 'holding' ? progress : 0);
            }

            // waiting: a picture was taken
            if (changed < leave) {
                if (emptySince === null) emptySince = now;
                if (now - emptySince >= config.leaveMs) go('empty', frame, now);
                return result();
            }
            emptySince = null;
            if (moves(frame)) {
                anchor = Float32Array.from(frame);
                stillSince = now;
            }
            if (now - stillSince >= config.adoptMs || now - stateSince >= config.giveUpMs) adopt(frame, now);
            return result();
        }

        reset();
        return {
            /** Feed one frame. armed=false watches the scene but does not count towards a picture. */
            push(frame, now, armed = true) {
                const out = step(frame, now, armed);
                last = Float32Array.from(frame);
                lastTime = now;
                return out;
            },
            /** A picture was taken by hand: do not take another one of the same scene. */
            captured(now) {
                if (state !== 'learning' && last) go('waiting', last, now);
            },
            /** Call when frames stop for a while (hidden tab): keeps the empty scene. */
            pause() {
                last = null;
                if (state === 'holding') state = 'empty';
                if (state === 'waiting') stillSince = stateSince = Infinity;
            },
            resume(now) {
                if (state === 'waiting') stillSince = stateSince = now;
            },
            reset,
            get state() {
                return state;
            }
        };
    }

    /**
     * The part of the camera picture that lies inside the corner marks, plus a margin, in camera
     * pixels: { x, y, width, height }. The video fills its view like `object-fit: cover` and may
     * be mirrored. `guide` is the marked area in the view, measured from its top left corner;
     * `margin` is a share of the guide's size on each side.
     */
    function cropRect({ videoWidth, videoHeight, viewWidth, viewHeight, guide, mirrored = true, margin = 0.05 }) {
        const scale = Math.max(viewWidth / videoWidth, viewHeight / videoHeight);
        const left = (viewWidth - videoWidth * scale) / 2;
        const top = (viewHeight - videoHeight * scale) / 2;
        const grownX = guide.width * margin;
        const grownY = guide.height * margin;
        // A mirrored view shows the right edge of the camera picture on the left.
        const x = (mirrored ? viewWidth - guide.x - guide.width : guide.x) - grownX;
        const within = (value, max) => Math.min(max, Math.max(0, Math.round(value)));
        const x0 = within((x - left) / scale, videoWidth);
        const x1 = within((x + guide.width + 2 * grownX - left) / scale, videoWidth);
        const y0 = within((guide.y - grownY - top) / scale, videoHeight);
        const y1 = within((guide.y + guide.height + grownY - top) / scale, videoHeight);
        return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    }

    const api = { createPresence, changedShare, cropRect, SENSITIVITY };
    if (typeof window !== 'undefined') (window.EasyBin = window.EasyBin || {}).presence = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
