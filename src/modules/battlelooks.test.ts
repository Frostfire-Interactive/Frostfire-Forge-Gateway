import { expect, test } from "bun:test";
import { glowAt, placeOn, spotsOn } from "../webserver/public/js/core/aoeground";
import { finenessOf } from "../webserver/public/js/core/particleshape";
import { waitingFor } from "../webserver/public/js/core/battlescore";
import { effectSource, shareCrowd, shareGround } from "../webserver/public/js/core/effectparticles";
import { glide, kept, nearest, onMap, onScreen, wholeMap, zoomed } from "../webserver/public/js/core/livebattlelens";
import { fadeNames, nameAlpha, setFaintPlates } from "../webserver/public/js/core/namefade";
import { artIn } from "../webserver/public/js/core/pictureart";

// (the cast bar lies on whole pixels of the screen, so it asks the page for its zoom)
const page = globalThis as any;
page.window ??= { devicePixelRatio: 1 };
page.localStorage ??= { getItem: () => null, setItem: () => {} };
const { fitted, secondsLeft, spellLabel } = await import("../webserver/public/js/core/castbar");

test("the seconds left of a cast are never wider than 0.0", () => {
  expect([-5, 0, 449, 1500, 9940, 9960, 12_400].map(secondsLeft)).toEqual(["0.0", "0.0", "0.4", "1.5", "9.9", "10", "12"]);
});

test("the player's own cast bar has the bar and the colors of those over the heads", async () => {
  const read = (file: string) => Bun.file(new URL(`../webserver/public/${file}`, import.meta.url)).text();
  const ui = await read("js/core/ui.ts"), css = await read("css/game.css"), page = await read("game.html");
  expect(ui).toContain('barPicture("casting")');
  expect(ui).toContain("barPicture(spell as CastState)");
  expect(css).toContain("background: var(--bar, #ffb020)");
  expect(css).not.toContain("ui-castbar.png");
  // (over the hotbar, also where that has moved out of the way of the chat)
  expect(ui).toContain("for (const bar of [castbar, activeCastbarClone]) if (bar) bar.style.translate = hotbar.style.translate;");
  // (ui.ts finds its parts by their place)
  const parts = page.slice(page.indexOf('<div id="castbar"'), page.indexOf('<div id="hotbar"')).match(/(?:id|class)="castbar-\w+/g);
  expect(parts).toEqual(['class="castbar-track', 'id="castbar-progress', 'id="castbar-text', 'id="castbar-time']);
});

test("the bars of the hotbar say what they stand at only while the mouse is over it", async () => {
  const read = (file: string) => Bun.file(new URL(`../webserver/public/${file}`, import.meta.url)).text();
  const css = await read("css/game.css"), page = await read("game.html");
  for (const id of ["health-bar-value", "mana-bar-value", "xp-bar-value"]) expect(page).toContain(`id="${id}" class="hotbar-value ui"`);
  expect(css.slice(css.indexOf(".hotbar-value {"))).toMatch(/^[^}]*display: none;/);
  expect(css).toContain("#hotbar:hover .hotbar-value { display: flex; }");
});

test("a spell's name fits in its cast bar", () => {
  expect(spellLabel("acid_flask")).toBe("Acid Flask");
  const wide = (text: string) => text.length * 5;
  expect(fitted("Fireball", 58, wide)).toBe("Fireball");
  const cut = fitted("Summon Zombie Horde", 58, wide);
  expect(cut).toEndWith("...");
  expect(wide(cut)).toBeLessThanOrEqual(58);
});

/** The same numbers in every run. */
const dice = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test("the glow under a spell is even over most of it, and gone where the spell ends without a line", () => {
  for (const far of [0, 0.2, 0.5]) expect(glowAt(far)).toBe(1);
  for (const far of [1, 1.2]) expect(glowAt(far)).toBe(0);
  for (let far = 0; far < 1; far += 0.01) expect(glowAt(far) - glowAt(far + 0.01)).toBeLessThan(0.04);
});

test("flames burn all over a spell's ground: every spot has its turn, the outermost near the edge", () => {
  const spots = spotsOn(160, dice()), far = spots.map((s) => Math.hypot(s.x, s.y));
  expect(Math.max(...far)).toBeLessThanOrEqual(160);
  expect(Math.max(...far)).toBeGreaterThan(145);
  // (no bare ground: from any place inside a flame is near)
  for (let x = -110; x <= 110; x += 10) for (let y = -110; y <= 110; y += 10) expect(Math.min(...spots.map((s) => Math.hypot(s.x - x, s.y - y)))).toBeLessThan(60);
  const place = placeOn(160, dice()), flame = { name: "Flame", size: 40, size_end: 9, velocity: { x: 0, y: -60 } }, at = spotsOn(160, dice());
  const lit = new Set(at.map(() => { const p = place(flame); return at.findIndex((s) => Math.abs(s.x - p.x) <= 5 && Math.abs(s.y - p.y) <= 5); }));
  expect(lit.size).toBe(at.length);
  expect(lit.has(-1)).toBe(false);
  // (small ones start closer together, so that they are seen as one flame)
  const low = placeOn(160, dice()), close = spotsOn(160, dice()), small = { ...flame, size: 14, size_end: 4 };
  for (let n = 0; n < 200; n++) { const p = low(small); expect(close.some((s) => Math.abs(s.x - p.x) <= 1.41 && Math.abs(s.y - p.y) <= 1.41)).toBe(true); }
});

test("a small dot is drawn finer than the world's pixels, so that it is as small as it is meant to be", () => {
  expect([4, 14, 15, 32, 33, 200].map((side) => finenessOf("round", side))).toEqual([4, 4, 2, 2, 1, 1]);
  expect([finenessOf("star", 200), finenessOf("ring", 200)]).toEqual([4, 4]);
});

test("what falls on a spell's ground starts above it and comes down within it", () => {
  const place = placeOn(100, dice()), snow = { name: "Snow", size: 8, velocity: { x: 40, y: 200 }, localposition: { x: -24, y: -120 } };
  for (let n = 0; n < 200; n++) { const p = place(snow); expect(Math.hypot(p.x + 24, p.y + 120)).toBeLessThanOrEqual(100); }
  // (and a spell on hardly any ground has one spot, in its middle)
  expect(spotsOn(10)).toEqual([{ x: 0, y: 0 }]);
});

test("ground out of view gives off nothing and takes nothing from what is in view", () => {
  const field = (x: number) => { const s = effectSource(); s.position.x = x; s.particles = [{ name: "Flame", amount: 100, interval: 1, lifetime: 100000 }]; s.live = new Set(["Flame"]); return s; };
  const near = field(0), far = field(5000);
  shareGround([near, far], (x) => x < 1000, 100);
  expect([near.share, far.share]).toEqual([1, 0]);
  const second = field(10);
  shareGround([near, second, far], (x) => x < 1000, 100);
  expect([near.share, second.share, far.share]).toEqual([0.5, 0.5, 0]);
});

test("with a target all other plates fade to a fifth, or as far as the server says, and come back without one", () => {
  const other = {}, picked = {};
  fadeNames(false);
  expect([nameAlpha(other, false, 0), nameAlpha(picked, true, 0)]).toEqual([1, 1]);
  fadeNames(true);
  const half = nameAlpha(other, false, 90);
  expect(half).toBeLessThan(1);
  expect(half).toBeGreaterThan(0.3);
  expect([nameAlpha(other, false, 1000), nameAlpha(picked, true, 1000)]).toEqual([0.2, 1]);
  setFaintPlates(40);
  setFaintPlates(undefined);
  expect(nameAlpha(other, false, 2000)).toBeCloseTo(0.4);
  setFaintPlates(20);
  fadeNames(false);
  expect(nameAlpha(other, false, 3000)).toBe(1);
});

test("the drawn part of a picture is found", () => {
  const data = new Uint8ClampedArray(8 * 6 * 4);
  expect(artIn(data, 8, 6)).toBeNull();
  for (const [x, y] of [[2, 1], [5, 4]] as const) data[(y * 8 + x) * 4 + 3] = 255;
  expect(artIn(data, 8, 6)).toEqual({ left: 2, right: 6, top: 1, feet: 5 });
});

test("a crowd's particles stay within the most, each giving off the same share", () => {
  const crowd = Array.from({ length: 10 }, () => {
    const one = effectSource(), particle = { name: "Fire", amount: 40, lifetime: 1000, interval: 1 };
    one.particles = [particle] as any; one.live = new Set(["Fire"]);
    return one;
  });
  shareCrowd(crowd, 100);
  expect(new Set(crowd.map((one) => one.share)).size).toBe(1);
  expect(crowd[0]!.share).toBeCloseTo(0.25);
  shareCrowd(crowd, 400);
  expect(crowd[0]!.share).toBe(1);
  shareCrowd(crowd, 0);
  expect(crowd[0]!.share).toBe(1);
});

test("the players waiting are those of the fullest queue open to the player", () => {
  const one = (waiting: number, minPlayers: number, locked: string | null = null) => ({ waiting, minPlayers, locked });
  expect(waitingFor([one(3, 10), one(7, 20), one(30, 5, "Level 60")])).toEqual({ waiting: 7, needed: 20 });
  expect(waitingFor([])).toEqual({ waiting: 0, needed: 0 });
});

const box = { width: 800, height: 600 }, map = { width: 6400, height: 9600 };
test("the live map starts whole, never shrinks below that, and stays on the map", () => {
  const whole = wholeMap(box, map);
  expect(whole.scale).toBeCloseTo(0.0625);
  expect(onScreen(whole, box, { x: 3200, y: 4800 })).toEqual({ x: 400, y: 300 });
  expect(zoomed(whole, box, map, { x: 0, y: 0 }, 0.1)).toEqual(whole);
  const corner = kept({ x: -500, y: -500, scale: 0.5 }, box, map);
  expect(onScreen(corner, box, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
});

test("zooming keeps the spot under the pointer", () => {
  const pointer = { x: 420, y: 250 }, from = kept({ x: 3200, y: 4800, scale: 0.3 }, box, map), spot = onMap(from, box, pointer), to = zoomed(from, box, map, pointer, 1.5);
  expect(to.scale).toBeCloseTo(0.45);
  const now = onScreen(to, box, spot);
  expect(now.x).toBeCloseTo(pointer.x);
  expect(now.y).toBeCloseTo(pointer.y);
});

test("dots glide from look to look, except when a player was taken far away, and the nearest is picked", () => {
  expect(glide({ name: "a", from: { x: 0, y: 0 }, to: { x: 100, y: 50 } }, 0.5)).toEqual({ x: 50, y: 25 });
  expect(glide({ name: "a", from: { x: 0, y: 0 }, to: { x: 5000, y: 0 } }, 0.1)).toEqual({ x: 5000, y: 0 });
  const marks = [{ id: 1, at: { x: 10, y: 0 } }, { id: 2, at: { x: 4, y: 0 } }];
  expect(nearest(marks, { x: 0, y: 0 }, 12)?.id).toBe(2);
  expect(nearest(marks, { x: 100, y: 0 }, 12)).toBeNull();
});
