import { expect, test } from "bun:test";
// worldzoom.ts reads the page: a bare stand-in is enough for the zoom's ease.
const page = globalThis as any;
const realWindow = page.window, realDocument = page.document, realStorage = page.localStorage;
const handlers: Record<string, (event: any) => void> = {};
page.window = {
  innerWidth: 1600, innerHeight: 800, devicePixelRatio: 1,
  matchMedia: () => ({ matches: false }),
  addEventListener: (type: string, fn: (event: any) => void) => { handlers[type] = fn; },
};
page.document = { getElementById: () => null };
page.localStorage = { getItem: () => null, setItem() {} };
const pageWindow = page.window;
const zoom = await import("../webserver/public/js/core/worldzoom");

// The camera is placed for the zoom the frame is drawn at. Placed for the last frame's zoom while the zoom eases, a
// small map's edge swings past where it stops (under the hotbar) and back.

test("the zoom stepped before the camera is the zoom the frame is drawn at", () => {
  try {
    const ctx = { setTransform() {} } as any;
    zoom.installWorldZoom();
    zoom.applyWorldTransform(ctx, 1000);
    // one level in, as Ctrl + plus asks
    handlers.keydown!({ ctrlKey: true, key: "+", preventDefault() {} });
    zoom.stepWorldZoom(1016);
    const placedFor = zoom.userZoom();
    expect(placedFor).toBeGreaterThan(1);
    zoom.applyWorldTransform(ctx, 1016);
    expect(zoom.userZoom()).toBe(placedFor);
    // while the zoom eases nothing is put on a whole pixel: a map's edge kept in place (above the hotbar) would flick
    // between two rows of pixels each frame
    expect(zoom.snapWorld(10.3)).toBe(10.3);
    let t = 1016;
    while (zoom.userZoom() !== 2 && t < 5000) zoom.stepWorldZoom((t += 16));
    expect(zoom.userZoom()).toBe(2);
    expect(zoom.snapWorld(10.3)).toBe(10.5);

    // A camera on its way is between pixels: whole ones and the part left over add up to where it is, so each frame's
    // step is as long as the last. Come to rest it is on a whole one, and so is the side it does not go to.
    const steps: number[] = [];
    let was = NaN;
    zoom.betweenPixels(50.3, 20.3, 0);
    for (let i = 1; i <= 60; i++) {
      const at = 50.3 + i * 1.0417, by = zoom.betweenPixels(at, 20.3, i * 7);
      expect(by.y).toBe(0);
      expect(Math.abs(by.x)).toBeLessThanOrEqual(0.5);
      const x = zoom.worldOffset(at, 20.3).x * 2 + by.x;
      if (i > 1) steps.push(was - x);
      was = x;
    }
    for (const step of steps) expect(Math.abs(step - 2.0834)).toBeLessThan(0.01);
    expect(zoom.betweenPixels(50.3 + 60 * 1.0417, 20.3, 60 * 7 + 200)).toEqual({ x: 0, y: 0 });

    // the farthest and closest zoom the server sends
    const settle = () => { for (let i = 0; i < 400; i++) zoom.stepWorldZoom((t += 16)); return zoom.userZoom(); };
    const press = (key: string) => { handlers.keydown!({ ctrlKey: true, key, preventDefault() {} }); return settle(); };
    zoom.setZoomLimits({ farthest: 2, farthestTouch: 1, closest: 4 });
    expect(zoom.userZoom()).toBe(2);
    expect(press("-")).toBe(2);
    expect([press("+"), press("+"), press("+")]).toEqual([3, 4, 4]);
    expect(press("0")).toBe(2);
    // whatever the limits and the screen, every level puts a whole number of screen pixels to a pixel of the art
    let touch = false;
    page.window.matchMedia = () => ({ matches: touch });
    for (touch of [false, true]) for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.625, 3]) for (const farthest of [1, 1.3, 1.5, 2, 2.5, 4]) {
      page.window.devicePixelRatio = dpr;
      zoom.setZoomLimits({ farthest, farthestTouch: farthest, closest: 3 });
      press("0");
      expect(zoom.userZoom()).toBeGreaterThanOrEqual(farthest - 1e-6);
      for (const key of ["0", "+", "+", "+"]) {
        press(key);
        const pixels = zoom.canvasDpr() * zoom.worldZoom();
        expect(Math.abs(pixels - Math.round(pixels))).toBeLessThan(1e-9);
      }
    }
    touch = false;
    page.window.devicePixelRatio = 1;
    settle();
    // changed while playing: the view goes to the nearest level left
    zoom.setZoomLimits({ farthest: 2, farthestTouch: 1, closest: 2 });
    expect(settle()).toBe(2);
    expect(press("+")).toBe(2);
    // whoever the camera follows stays on one pixel of the screen as they walk, whatever the window and its density
    for (const [dpr, width] of [[1, 1601], [1.25, 1537], [1.5, 1281], [2, 1600], [3, 1111]] as const) {
      page.window.devicePixelRatio = dpr;
      page.window.innerWidth = width;
      settle();
      const pixels = zoom.canvasDpr() * zoom.worldZoom(), seen = new Set<number>();
      for (let x = 5000; x < 5004; x += 0.037) seen.add(Math.round((zoom.snapWorld(x) + zoom.worldOffset(x, 0).x) * pixels * 1000));
      expect(seen.size).toBe(1);
      expect([...seen][0]! % 1000).toBe(0);
    }
    page.window.devicePixelRatio = 1;
    page.window.innerWidth = 1600;
    settle();
    // nonsense or nothing changes nothing
    zoom.setZoomLimits({ farthest: "x", closest: 0 });
    zoom.setZoomLimits(undefined);
    expect(settle()).toBe(2);
  } finally {
    page.window = realWindow;
    page.document = realDocument;
    page.localStorage = realStorage;
  }
});

test("two fingers on the world zoom it as they go, and let go it settles on a level", () => {
  Object.assign(page, { window: { ...pageWindow }, document: { getElementById: () => null }, localStorage: { getItem: () => null, setItem() {} } });
  try {
    zoom.installWorldZoom();
    zoom.setZoomLimits({ farthest: 1, farthestTouch: 1, closest: 3 });
    const fingers = (type: string, apart: number, on = "game") => handlers[type]!({ type, touches: apart ? [{ clientX: 0, clientY: 0, target: { id: "game" } }, { clientX: apart, clientY: 0, target: { id: on } }] : [] });
    let t = 90000;
    const settle = () => { for (let i = 0; i < 200; i++) zoom.stepWorldZoom((t += 16)); return zoom.userZoom(); };
    handlers.keydown!({ ctrlKey: true, key: "0", preventDefault() {} });
    expect(settle()).toBe(1);
    // as far as the fingers go, and held there
    fingers("touchstart", 100);
    fingers("touchmove", 170);
    expect(settle()).toBeCloseTo(1.7);
    expect(zoom.pinching()).toBe(true);
    fingers("touchend", 0);
    expect(settle()).toBe(2);
    // a short pinch goes one level too, one that hardly moved none, and none goes past the closest
    fingers("touchstart", 100);
    fingers("touchmove", 85);
    fingers("touchend", 0);
    expect(settle()).toBe(1);
    fingers("touchstart", 100);
    fingers("touchmove", 104);
    fingers("touchend", 0);
    expect(settle()).toBe(1);
    fingers("touchstart", 100);
    fingers("touchmove", 900);
    expect(zoom.userZoom()).toBe(3);
    fingers("touchend", 0);
    // a finger on the joystick is not one of the two
    fingers("touchstart", 100, "virtual-joystick-stick");
    fingers("touchmove", 40, "virtual-joystick-stick");
    fingers("touchend", 0);
    expect(settle()).toBe(3);
  } finally {
    Object.assign(page, { window: realWindow, document: realDocument, localStorage: realStorage });
  }
});
