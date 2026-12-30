import { afterAll, beforeAll, expect, test } from "bun:test";
import { onOwnPicture } from "../webserver/public/js/core/ownpicture";
const page = globalThis as any, before = { document: page.document, window: page.window, localStorage: page.localStorage };
/** A pen on which a letter is half as wide as the font is high, that notes the rectangles filled and where pictures are laid. */
function pen(scale = 1) {
  const said: any = { rects: [] as any[], pictures: [] as any[], texts: [] as string[] };
  let m = { a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 };
  const kept: any[] = [];
  return Object.assign(said, {
    font: "", fillStyle: "", strokeStyle: "", globalAlpha: 1, shadowColor: "", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, textAlign: "",
    save() { kept.push({ m: { ...m }, alpha: this.globalAlpha }); }, restore() { const was = kept.pop(); m = was.m; this.globalAlpha = was.alpha; },
    translate(x: number, y: number) { m = { ...m, e: m.e + x * m.a, f: m.f + y * m.d }; }, scale(x: number, y: number) { m = { ...m, a: m.a * x, d: m.d * y }; },
    getTransform: () => ({ ...m }),
    measureText(text: string) { return { width: text.length * parseInt(this.font.replace("bold ", ""), 10) / 2, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2 }; },
    fillRect(x: number, y: number, w: number, h: number) { said.rects.push({ x: x * m.a + m.e, y: y * m.d + m.f, w: w * m.a, h: h * m.d, color: this.fillStyle }); },
    drawImage(canvas: any, x: number, y: number, w: number) { said.pictures.push({ x: x * m.a + m.e, y: y * m.d + m.f, w: w * m.a, text: canvas.pen.texts[0], fill: canvas.pen.fillStyle }); },
    strokeText() {}, fillText(text: string) { said.texts.push(text); },
  });
}
let plates: typeof import("../webserver/public/js/core/overheadplate"), bars: typeof import("../webserver/public/js/core/castbar"), barsOf: typeof import("../webserver/public/js/core/platebars"), sizes: typeof import("../webserver/public/js/core/namesize");
beforeAll(async () => {
  page.window ??= { devicePixelRatio: 1 };
  page.localStorage ??= { getItem: () => null, setItem: () => {} };
  page.document = { createElement: () => { const own = pen(); return { width: 0, height: 0, pen: own, getContext: () => own }; } };
  plates = await import("../webserver/public/js/core/overheadplate");
  bars = await import("../webserver/public/js/core/castbar");
  barsOf = await import("../webserver/public/js/core/platebars");
  sizes = await import("../webserver/public/js/core/namesize");
});
afterAll(() => { Object.assign(page, before); });

const mage = (stats: object, more: object = {}) => ({ stats: { health: 100, total_max_health: 100, level: 50, ...stats }, ...more });

/** What a plate over a mage says. */
const says = (stats: any = {}, more: object = {}) => ({ bar: true, cast: true, name: "Someone", color: "#fff", clear: 1, level: 50, ownLevel: 50, health: 100, most: 100, shield: 0, ...stats, ...more });

test("everyone alive has the bar, and one dead or a ghost has the name alone", () => {
  expect(plates.partsOfPlayer(mage({}), false)).toEqual({ bar: true, cast: true });
  for (const more of [{ isDead: true }, { isGhost: true }, { stats: null }, { stats: {} }]) expect(plates.partsOfPlayer(mage({}, more), false)).toEqual({ bar: false, cast: false });
});

test("a plate stays where it is when a cast begins and ends: the place of the cast bar is always there", () => {
  const over = (more: object, own: boolean) => plates.plateOver(22, plates.partsOfPlayer(mage({}, more), own), 2);
  for (const own of [false, true]) expect(over({ castingSpell: "Fireball" }, own)).toBe(over({}, own));
  // (one's own cast bar is over the hotbar: one's own plate keeps no place for it)
  expect(over({}, true)).toBeLessThan(over({}, false));
  const rows = plates.plateRows({ bar: true, cast: true });
  expect(rows.height).toBeGreaterThanOrEqual(rows.cast + bars.castBarHeight());
  expect(Object.values(rows).every(Number.isInteger)).toBe(true);
});

test("a plate with less on it is less high, and a name alone is in the middle", () => {
  expect(plates.plateRows({ bar: false, cast: false }).height).toBeLessThan(plates.plateRows({ bar: true, cast: false }).height);
  const on = pen();
  plates.drawOverheadPlate(on, 100, 200, 22, 1, says({}, { bar: false, cast: false, name: "Innkeeper Bo" }));
  expect(on.rects).toEqual([]);
  expect(on.pictures.map((p: any) => [p.text, p.x + p.w / 2])).toEqual([["Innkeeper Bo", 100]]);
});

test("one's own level is white at any level, and another's has the color of how it stands to one's own", () => {
  const color = (level: number, ownLevel?: number) => { const on = pen(); plates.drawOverheadPlate(on, 100, 200, 22, 1, says({ level, ownLevel })); return on.pictures.find((p: any) => p.text === `${level}`).fill; };
  expect([1, 25, 50].map((level) => color(level))).toEqual(["#ffffff", "#ffffff", "#ffffff"]);
  expect([color(50, 50), color(60, 50)]).toEqual(["#ffff00", "#ff2020"]);
});

test("the bar changes color as the HUD's does", () => {
  expect([1, 0.8, 0.79, 0.5, 0.49, 0.3, 0.29, 0].map(barsOf.healthColor)).toEqual(["green", "green", "yellow", "yellow", "orange", "orange", "red", "red"]);
  expect(barsOf.turnHue([104, 184, 82], 0)).toEqual([104, 184, 82]);
  const [r, g, b] = barsOf.turnHue([104, 184, 82], 250);
  expect(r).toBeGreaterThan(Math.max(g, b) * 1.5);
});

test("the plates of a frame are drawn from behind to in front, once each", () => {
  const drawn: string[] = [], a = {}, b = {};
  plates.platesLater(a, 50, () => drawn.push("wrong"));
  plates.platesLater(a, 50, () => drawn.push("front"));
  plates.platesLater(b, 20, () => drawn.push("behind"), true);
  const all = plates.takePlates();
  all.forEach((one) => one.draw(null as any));
  expect(drawn).toEqual(["behind", "front"]);
  expect(all.map((one) => one.own)).toEqual([true, false]);
  expect(plates.takePlates()).toEqual([]);
});

test("the target's plate is over all others, wherever it stands", () => {
  const drawn: string[] = [], put = (name: string, y: number, target = false) => plates.platesLater({}, y, () => drawn.push(name), false, target);
  put("target", 10, true);
  put("in front", 90);
  put("beside", 40);
  for (const one of plates.takePlates()) one.draw(null as any);
  expect(drawn).toEqual(["beside", "in front", "target"]);
});

test("the top of a body that is one picture is the highest it had as it came in, whatever it does later", () => {
  const slime = {};
  expect(plates.topOver(slime, null, 2, 0)).toBe(44);
  expect([[30, 0], [36, 500], [33, 900], [60, 5000], [10, 9000]].map(([up, at]) => plates.topOver(slime, up!, 2, at))).toEqual([30, 36, 36, 36, 36]);
  expect(plates.topOver(slime, 15, 1, 9000)).toBe(15);
});

test("health is short, and only someone dead has 0% and only someone unhurt 100%", () => {
  expect([517, 999, 1000, 4230, 99_940, 99_960, 186_800, 999_499, 999_500, 2_400_000].map(plates.shortHealth)).toEqual(["517", "999", "1.0K", "4.2K", "99.9K", "100K", "187K", "999K", "1.0M", "2.4M"]);
  expect(plates.healthFigures(3182, 4300)).toBe("3.2K (74%)");
  expect(plates.healthFigures(4300, 4300)).toBe("4.3K (100%)");
  expect(plates.healthFigures(4299, 4300)).toBe("4.3K (99%)");
  expect(plates.healthFigures(1, 4300)).toBe("1 (1%)");
  expect(plates.healthFigures(0, 4300)).toBe("0 (0%)");
});

test("a shield follows the health, which makes room for one that goes past the end of the bar", () => {
  expect(plates.barShares(50, 100, 0)).toEqual({ health: 0.5, shield: 0 });
  expect(plates.barShares(50, 100, 25)).toEqual({ health: 0.5, shield: 0.25 });
  expect(plates.barShares(100, 100, 25)).toEqual({ health: 0.8, shield: 0.2 });
  expect(plates.barShares(0, 0, 0)).toEqual({ health: 0, shield: 0 });
});

test("everything on the plate lies on whole pixels, is one size at every zoom and stays between the ends of its bar", () => {
  for (const zoom of [1, 2, 3]) {
    const on = pen(zoom), one = says({ health: 80, shield: 40 }, { name: "A Very Long Name Of Someone Here" }), wide = sizes.plateWidth();
    plates.drawOverheadPlate(on, 100, 200, 22, zoom, one);
    const [rim, health, shield] = on.rects;
    expect([rim.w, rim.h]).toEqual([wide + 2, 9]);
    expect([health.w, health.h, health.x]).toEqual([Math.round(wide * 2 / 3), 7, 100 * zoom - wide / 2]);
    expect([shield.x, shield.x + shield.w, shield.h]).toEqual([health.x + health.w, health.x + wide, 7]);
    for (const at of [...on.rects, ...on.pictures]) for (const v of [at.x, at.y]) expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-6);
    const texts = on.pictures.map((p: any) => p.text);
    expect(texts[0]).toBe("50");
    expect(texts[1]).toEndWith("...");
    expect(texts[2]).toBe("80 (80%)");
    // (each picture has 4 px around its text)
    for (const p of on.pictures) { expect(p.x).toBeGreaterThanOrEqual(health.x - 5); expect(p.x + p.w).toBeLessThanOrEqual(health.x + wide + 6); }
    expect(on.pictures[1].x + on.pictures[1].w - 4).toBeLessThanOrEqual(on.pictures[0].x + 4 + 1);
    // the cast bar goes into the place kept for it, clear of the figures over it, thinner than the bar of health, its left end under that one's and the time beside it, up to the right end
    const top = 200 - plates.plateOver(22, one, zoom) + plates.plateRows(one).cast / zoom, cast = pen(zoom);
    bars.drawCastBar(cast, 100, top, zoom, "Summon Zombie Horde", 0.5, "casting", 1400);
    const [track, fill] = cast.rects;
    expect([track.x, fill.x, fill.w]).toEqual([rim.x, health.x, Math.round((track.w - 2) / 2)]);
    expect(track.h).toBeLessThan(rim.h);
    const [time] = cast.pictures;
    expect(time.x + 4).toBeGreaterThan(track.x + track.w);
    expect(time.x + time.w - 4).toBe(health.x + wide);
    expect(track.y - rim.y).toBeGreaterThan(rim.h + 14);
    expect(track.y + bars.castBarHeight()).toBeLessThanOrEqual((200 - 22) * zoom);
    expect(cast.pictures.map((p: any) => p.text)).toEqual(["1.4", expect.stringMatching(/^Summon/)]);
    for (const p of cast.pictures) { expect(p.x + 4).toBeGreaterThan(fill.x); expect(p.x + p.w - 4).toBeLessThanOrEqual(fill.x + wide); }
  }
});

test("the plate stays as high as it is while the head bobs, and rises over a mount", () => {
  const image = { complete: true, naturalWidth: 0 }, who: any = mage({});
  expect(plates.headOver(who)).toBe(22);
  expect(plates.headOver({ ...who, layeredAnimation: { layers: { head: { frames: [{ imageElement: image }], currentFrame: 0 } } } })).toBe(22);
});

test("the cloud of one who types is up and to the right of the head, its tail beside it, whatever is on the plate", () => {
  for (const more of [{}, { isGhost: true }, { castingSpell: "Fireball" }]) expect(plates.typingSpot(mage({}, more))).toEqual({ x: -5, up: 58 });
});

test("the server's sizes are taken, and nonsense changes nothing", () => {
  const was = [sizes.plateNameSize(), sizes.plateWidth()];
  sizes.setPlateSize({ size: { screen: 20 }, width: { screen: 151 } });
  expect([sizes.plateNameSize(), sizes.plateTextSize(), sizes.plateWidth()]).toEqual([20, 16, 152]);
  for (const nothing of [undefined, null, {}, { size: { screen: "x" }, width: 5 }]) sizes.setPlateSize(nothing as any);
  expect(sizes.plateNameSize()).toBe(20);
  sizes.setPlateSize({ size: { screen: was[0] }, width: { screen: was[1] } });
});

test("someone painted on a picture of their own has the same over and under their letters as anyone else", () => {
  const order: string[] = [], picture = pen(), nothing = () => {};
  let painted: string[] = [];
  const scene: any = Object.assign(pen(), { unlit(draw: () => void) { draw(); return true; } });
  const lay = () => { order.push(...painted); painted = []; };
  onOwnPicture(scene, lay, () => {
    painted.push("shadow");
    plates.drawSign(picture as any, {}, 0, 1, (on) => { order.push(on === scene ? "letters, unlit" : "letters in the picture"); });
    painted.push("body", "smoke");
  });
  expect(order).toEqual(["shadow", "letters, unlit", "body", "smoke"]);
  // on a 2D canvas they stay in the picture
  let on: unknown = null;
  onOwnPicture(pen() as any, nothing, () => plates.drawSign(picture as any, {}, 0, 1, (there) => { on = there; }));
  expect(on).toBe(picture);
});

test("after a picture that failed letters are drawn where they are told to be", () => {
  const scene: any = Object.assign(pen(), { unlit: () => true }), own = pen();
  expect(() => onOwnPicture(scene, () => {}, () => { throw new Error("no picture"); })).toThrow("no picture");
  let on: unknown = null;
  plates.drawSign(own as any, {}, 0, 1, (there) => { on = there; });
  expect(on).toBe(own);
});

test("a ghost in front of a portal, drawn on its own layer all the while, keeps its letters for after the light", () => {
  const scene: any = Object.assign(pen(), { unlit: () => false });
  onOwnPicture(scene, () => {}, () => plates.drawSign(scene, {}, 0, 1, () => {}));
  expect(plates.takeSigns()).toHaveLength(1);
});
