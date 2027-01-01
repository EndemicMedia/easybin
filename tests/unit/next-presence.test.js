/** Station auto-capture logic on synthetic grayscale frames. */
const { createPresence, changedShare, SENSITIVITY } = require('../../next/station/presence.js');

const W = 64;
const H = 48;
const STEP = 150;

// An empty scene with some texture, optionally with rectangles in it.
function scene({ items = [], light = 0, noise = 0, seed = 1 } = {}) {
    const frame = new Uint8Array(W * H);
    let random = seed;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            random = (random * 16807) % 2147483647;
            let value = 90 + ((x * 3 + y) % 20) + light + (noise ? (random % (2 * noise + 1)) - noise : 0);
            for (const [ix, iy, iw, ih, tone] of items) {
                if (x >= ix && x < ix + iw && y >= iy && y < iy + ih) value = tone + light;
            }
            frame[y * W + x] = Math.max(0, Math.min(255, value));
        }
    }
    return frame;
}

const EMPTY = scene();
const BOTTLE = [26, 10, 12, 28, 220];
const WITH_BOTTLE = scene({ items: [BOTTLE] });
const CHAIR = [0, 20, 20, 28, 20];

function station(options) {
    const presence = createPresence(options);
    let time = 0;
    let captures = 0;
    return {
        presence,
        get captures() { return captures; },
        get time() { return time; },
        /** Show a frame (or a function of the frame number) for some milliseconds. */
        show(frame, ms, armed = true) {
            let out;
            for (let passed = 0, i = 0; passed < ms; passed += STEP, i++) {
                time += STEP;
                out = presence.push(typeof frame === 'function' ? frame(i) : frame, time, armed);
                if (out.capture) captures++;
            }
            return out;
        }
    };
}

const learned = options => {
    const s = station(options);
    s.show(EMPTY, 2000);
    return s;
};

// Something that never holds still.
const walking = i => scene({ items: [[(i * 7) % 40, 8, 18, 36, 200]] });

describe('changedShare', () => {
    test('ignores an overall brightness change', () => {
        expect(changedShare(scene({ light: 30 }), EMPTY, 28)).toBe(0);
    });

    test('counts the pixels an object covers', () => {
        expect(changedShare(WITH_BOTTLE, EMPTY, 28)).toBeCloseTo((12 * 28) / (W * H), 2);
    });

    test('still sees something that fills the whole picture', () => {
        expect(changedShare(new Uint8Array(W * H).fill(230), EMPTY, 28)).toBeGreaterThan(0.9);
    });
});

describe('station auto-capture', () => {
    test('learns the empty scene before it does anything', () => {
        const s = station();
        expect(s.show(EMPTY, 450).state).toBe('learning');
        expect(s.show(EMPTY, 1200).state).toBe('empty');
        expect(s.captures).toBe(0);
    });

    test('learns a scene that never holds still after a while', () => {
        const s = station();
        expect(s.show(walking, 29000).state).toBe('learning');
        expect(s.show(walking, 2000).state).not.toBe('learning');
        expect(s.captures).toBe(0);
    });

    test('takes one picture after the item was still for 1.2 seconds', () => {
        const s = learned();
        const early = s.show(WITH_BOTTLE, 900);
        expect(early.state).toBe('holding');
        expect(early.progress).toBeGreaterThan(0.3);
        expect(early.progress).toBeLessThan(1);
        expect(s.captures).toBe(0);
        s.show(WITH_BOTTLE, 750);
        expect(s.captures).toBe(1);
    });

    test('does not take another picture while the item stays or for a long time after', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 120000);
        expect(s.captures).toBe(1);
    });

    test('takes the next picture after the scene was empty again', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 2000);
        s.show(EMPTY, 1500);
        s.show(WITH_BOTTLE, 2000);
        expect(s.captures).toBe(2);
    });

    test('a single empty-looking frame is not enough to re-arm', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 2000);
        s.show(EMPTY, STEP);
        s.show(WITH_BOTTLE, 3000);
        expect(s.captures).toBe(1);
    });

    test('a moving item is not captured until it holds still', () => {
        const s = learned();
        s.show(walking, 10000);
        expect(s.captures).toBe(0);
        s.show(WITH_BOTTLE, 2000);
        expect(s.captures).toBe(1);
    });

    test('a slowly drifting item does not count as still', () => {
        const s = learned();
        s.show(i => scene({ items: [[4 + i, 10, 12, 28, 220]] }), 6000);
        expect(s.captures).toBe(0);
    });

    test('camera noise is neither an item nor movement', () => {
        const s = station();
        s.show(i => scene({ noise: 6, seed: i + 1 }), 3000);
        expect(s.show(i => scene({ noise: 6, seed: i + 50 }), 5000).state).toBe('empty');
        s.show(i => scene({ items: [BOTTLE], noise: 6, seed: i + 99 }), 2500);
        expect(s.captures).toBe(1);
    });

    test('slow and sudden light changes take no picture', () => {
        const s = learned();
        s.show(i => scene({ light: Math.min(60, i) }), 20000);
        s.show(scene({ light: 20 }), 3000);
        expect(s.captures).toBe(0);
    });

    test('follows a slow change of one side of the scene', () => {
        const s = learned();
        s.show(i => scene({ items: [[0, 0, 20, H, 100 + Math.min(70, i * 0.3)]] }), 0);
        // the left third brightens by about 1 grey level per second
        const out = s.show(i => {
            const frame = scene();
            for (let y = 0; y < H; y++) for (let x = 0; x < 20; x++) frame[y * W + x] += Math.round(i * 0.15);
            return frame;
        }, 60000);
        expect(out.state).toBe('empty');
        expect(s.captures).toBe(0);
    });

    test('a changed background costs one picture and is then the new empty scene', () => {
        const s = learned();
        const moved = scene({ items: [CHAIR] });
        s.show(moved, 120000);
        expect(s.captures).toBe(1);
        expect(s.presence.state).toBe('empty');
        s.show(scene({ items: [CHAIR, BOTTLE] }), 2000);
        expect(s.captures).toBe(2);
    });

    test('a door that opens and closes costs one picture in total', () => {
        const s = learned();
        const open = scene({ items: [[44, 0, 20, 48, 10]] });
        for (let i = 0; i < 6; i++) {
            s.show(open, 60000);
            s.show(EMPTY, 60000);
        }
        expect(s.captures).toBe(1);
    });

    test('an item held very long is forgotten and can be shown again', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 12000); // adopted as background
        s.show(EMPTY, 3000); // recognised as the old empty scene, no picture
        expect(s.captures).toBe(1);
        s.show(WITH_BOTTLE, 2000);
        expect(s.captures).toBe(2);
    });

    test('a scene that keeps flickering after a picture does not repeat', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 2000);
        s.show(walking, 90000);
        expect(s.captures).toBe(1);
    });

    test('takes no picture while not armed, then counts from zero', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 60000, false);
        expect(s.captures).toBe(0);
        s.show(WITH_BOTTLE, 900);
        expect(s.captures).toBe(0);
        s.show(WITH_BOTTLE, 900);
        expect(s.captures).toBe(1);
    });

    test('after a picture by hand the same scene is not taken again', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 450);
        s.presence.captured(s.time);
        s.show(WITH_BOTTLE, 6000);
        expect(s.captures).toBe(0);
        s.show(EMPTY, 1500);
        s.show(WITH_BOTTLE, 2000);
        expect(s.captures).toBe(1);
    });

    test('a pause keeps the empty scene and restarts the waiting times', () => {
        const s = learned();
        s.show(WITH_BOTTLE, 900);
        s.presence.pause();
        expect(s.presence.state).toBe('empty');
        s.show(WITH_BOTTLE, 900);
        expect(s.captures).toBe(0);
        s.show(WITH_BOTTLE, 900);
        expect(s.captures).toBe(1);
        s.presence.pause();
        s.presence.resume(s.time + 100000);
        s.show(EMPTY, 1500);
        expect(s.presence.state).toBe('empty');
        expect(s.captures).toBe(1);
    });

    test('reset starts learning again', () => {
        const s = learned();
        s.presence.reset();
        expect(s.presence.state).toBe('learning');
    });

    test('sensitivity decides how small an item can be', () => {
        const small = scene({ items: [[30, 20, 10, 10, 220]] }); // 3% of the picture
        for (const [sensitivity, expected] of [['low', 0], ['medium', 0], ['high', 1]]) {
            const s = learned({ sensitivity });
            s.show(small, 3000);
            expect(s.captures).toBe(expected);
        }
        expect(SENSITIVITY.low).toBeGreaterThan(SENSITIVITY.high);
    });
});

describe('the marked part of the camera picture', () => {
    const { cropRect } = require('../../next/station/presence.js');
    const guide = (w, h) => ({ x: w * .2, y: h * .09, width: w * .6, height: h * .82 });
    const camera = { videoWidth: 1280, videoHeight: 720 };

    test('a view shaped like the camera: the guide plus a margin', () => {
        expect(cropRect({ ...camera, viewWidth: 640, viewHeight: 360, guide: guide(640, 360) }))
            .toEqual({ x: 218, y: 35, width: 844, height: 650 });
    });

    test('a tall view cuts the sides of the camera picture', () => {
        const part = cropRect({ ...camera, viewWidth: 360, viewHeight: 720, guide: guide(360, 720), margin: 0 });
        // The video is shown 1280 wide in a 360 wide view: 460 are hidden on each side.
        expect(part).toEqual({ x: 532, y: 65, width: 216, height: 590 });
    });

    test('a wide view cuts top and bottom', () => {
        const part = cropRect({ ...camera, viewWidth: 1280, viewHeight: 360, guide: guide(1280, 360), margin: 0 });
        expect(part).toEqual({ x: 256, y: 212, width: 768, height: 296 });
    });

    test('a mirrored view takes the other side of the camera picture', () => {
        const left = { ...camera, viewWidth: 1280, viewHeight: 720, guide: { x: 0, y: 0, width: 100, height: 100 }, margin: 0 };
        expect(cropRect(left)).toMatchObject({ x: 1180, width: 100 });
        expect(cropRect({ ...left, mirrored: false })).toMatchObject({ x: 0, width: 100 });
    });

    test('never outside the camera picture', () => {
        expect(cropRect({ ...camera, viewWidth: 1280, viewHeight: 720, guide: { x: 0, y: 0, width: 1280, height: 720 } }))
            .toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    });
});
