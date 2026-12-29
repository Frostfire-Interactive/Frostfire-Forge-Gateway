import { describe, expect, test } from "bun:test";
import { colorOf } from "../webserver/public/js/core/glworld/color.ts";
import { nothing, placed, reachRect, scaleOf, Shelves, times, type Matrix } from "../webserver/public/js/core/glworld/placing.ts";
import { boxOf, circleOf, follow, followPattern, inkKey, lineOf, Path, ringOf, roundFade, sliceOf, tileOf } from "../webserver/public/js/core/glworld/shapes.ts";
import { Batch, layingOf } from "../webserver/public/js/core/glworld/batch.ts";
import { ON_PAGE, Pictures } from "../webserver/public/js/core/glworld/pictures.ts";
import { Layers } from "../webserver/public/js/core/glworld/layers.ts";
import { corners } from "../webserver/public/js/core/glworld/ribbon.ts";
import { hueRotate, saturate, sepia } from "../webserver/public/js/core/glworld/passes.ts";

const still: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const at = (e: number, f: number, zoom = 1): Matrix => ({ a: zoom, b: 0, c: 0, d: zoom, e, f });

/** A graphics card that notes what it is told. */
function card() {
  const told: { name: string; args: any[] }[] = [];
  const gl = new Proxy({} as any, {
    get(_, name: string) {
      if (/^[A-Z]/.test(name)) return name;
      return (...args: any[]) => {
        // (numbers handed over are kept as they are now: the same memory is filled again for the next call)
        told.push({ name, args: args.map((a) => (a instanceof Float32Array ? a.slice() : a)) });
        if (name === "getParameter") return 8192;
        return /^create|^get/.test(name) ? { name, nr: told.length } : undefined;
      };
    },
  });
  return { gl, all: (name: string) => told.filter((t) => t.name === name).map((t) => t.args) };
}

class Picture { constructor(readonly width = 16, readonly height = 16, readonly src = "") {} getContext() { return null; } }
class Sheet extends Picture {}
(globalThis as any).HTMLImageElement ??= Picture;
(globalThis as any).HTMLCanvasElement ??= Sheet;
const canvas = (width = 16, height = 16): any => {
  const made = Object.create((globalThis as any).HTMLCanvasElement.prototype), pen = { fillRect() {}, putImageData() {} };
  Object.defineProperties(made, { width: { value: width }, height: { value: height }, getContext: { value: () => pen } });
  return made;
};

describe("colors as numbers", () => {
  test("each way the game writes them", () => {
    expect(colorOf("#fff")).toEqual([255, 255, 255, 1]);
    expect(colorOf("#10203080")).toEqual([16, 32, 48, 128 / 255]);
    expect(colorOf("rgb(1, 2, 3)")).toEqual([1, 2, 3, 1]);
    expect(colorOf("rgba(1, 2, 3, 0.25)")).toEqual([1, 2, 3, 0.25]);
    expect(colorOf("rgb(10 20 30 / 50%)")).toEqual([10, 20, 30, 0.5]);
  });

  test("numbers past the end are held back, and what is no color is none", () => {
    expect(colorOf("rgba(300, -5, 0, 2)")).toEqual([255, 0, 0, 1]);
    expect(colorOf("#12345")).toBeNull();
    expect(colorOf("rgba(1, x, 3, 1)")).toBeNull();
  });
});

describe("where a picture goes", () => {
  test("the three ways to ask for it", () => {
    expect(placed([5, 6], 10, 20)).toEqual({ sx: 0, sy: 0, sw: 10, sh: 20, x: 5, y: 6, w: 10, h: 20 });
    expect(placed([5, 6, 30, 40], 10, 20)).toEqual({ sx: 0, sy: 0, sw: 10, sh: 20, x: 5, y: 6, w: 30, h: 40 });
    expect(placed([1, 2, 3, 4, 5, 6, 7, 8], 10, 20)).toEqual({ sx: 1, sy: 2, sw: 3, sh: 4, x: 5, y: 6, w: 7, h: 8 });
  });

  test("what is asked for past its edge is left out on both sides", () => {
    expect(placed([-5, 0, 10, 10, 100, 100, 20, 20], 10, 10)).toEqual({ sx: 0, sy: 0, sw: 5, sh: 10, x: 110, y: 100, w: 10, h: 20 });
    expect(placed([5, 5, 10, 10, 0, 0, 20, 20], 10, 10)).toEqual({ sx: 5, sy: 5, sw: 5, sh: 5, x: 0, y: 0, w: 10, h: 10 });
  });

  test("nothing is drawn of nothing, or at no place", () => {
    expect(placed([0, 0, 0, 10], 10, 10)).toBeNull();
    expect(placed([20, 0, 5, 5, 0, 0, 5, 5], 10, 10)).toBeNull();
    expect(placed([NaN, 0], 10, 10)).toBeNull();
  });

  test("a size below zero reaches the other way", () => {
    expect(placed([10, 10, -4, -6], 4, 6)).toEqual({ sx: 0, sy: 0, sw: 4, sh: 6, x: 6, y: 4, w: 4, h: 6 });
  });

  test("transforms one after the other, and the box and scale they give", () => {
    const m = times(at(10, 20, 2), at(3, 4));
    expect(m).toEqual(at(16, 28, 2));
    const box = nothing();
    reachRect(box, m, 0, 0, 5, 5);
    expect(box).toEqual({ left: 16, top: 28, right: 26, bottom: 38 });
    expect(scaleOf(m)).toBe(2);
  });
});

describe("a page is filled in rows", () => {
  test("side by side, then below the highest", () => {
    const shelves = new Shelves(100, 100);
    expect(shelves.place(60, 10)).toEqual({ x: 0, y: 0 });
    expect(shelves.place(40, 30)).toEqual({ x: 60, y: 0 });
    expect(shelves.place(10, 10)).toEqual({ x: 0, y: 30 });
  });

  test("a full page takes no more until it is cleared", () => {
    const shelves = new Shelves(100, 100);
    expect(shelves.place(101, 1)).toBeNull();
    expect(shelves.place(100, 80)).toEqual({ x: 0, y: 0 });
    expect(shelves.place(50, 30)).toBeNull();
    // (one that is low enough still fits)
    expect(shelves.place(50, 20)).toEqual({ x: 0, y: 80 });
    shelves.clear();
    expect(shelves.place(50, 30)).toEqual({ x: 0, y: 0 });
  });
});

describe("shapes that look the same have the same key", () => {
  const line = (m: Matrix, x: number) => { const path = new Path(); path.add("moveTo", m, [x, 0]); path.add("lineTo", m, [x + 10, 5]); return path; };

  test("the same shape somewhere else by whole pixels", () => {
    const a = line(at(0, 0), 0), b = line(at(300, 40), 0);
    expect(a.key(a.box.left, a.box.top)).toBe(b.key(b.box.left, b.box.top));
  });

  test("another size, shape or part of a pixel has another", () => {
    const key = line(at(0, 0), 0).key(0, 0);
    expect(line(at(0, 0, 2), 0).key(0, 0)).not.toBe(key);
    expect(line(at(0.5, 0), 0).key(0, 0)).not.toBe(key);
    const more = line(at(0, 0), 0);
    more.add("closePath", still, []);
    expect(more.key(0, 0)).not.toBe(key);
  });

  test("a circle's box holds all of it", () => {
    const path = new Path();
    path.add("arc", at(10, 10, 2), [5, 5, 3, 0, 7]);
    expect(path.box).toEqual({ left: 14, top: 14, right: 26, bottom: 26 });
  });

  const gradient = (places: number[], sizes: number[], ...stops: [number, string][]) => {
    const made = follow({ addColorStop() {} } as any, places, sizes);
    for (const [where, color] of stops) made.addColorStop(where, color);
    return made;
  };

  test("two gradients made alike are told to be", () => {
    const one = gradient([0, 0, 10, 0], [], [0, "#fff"], [1, "#000"]), two = gradient([0, 0, 10, 0], [], [0, "#fff"], [1, "#000"]);
    expect(inkKey(one, still, 0, 0)).toBe(inkKey(two, still, 0, 0)!);
    expect(inkKey(gradient([0, 0, 10, 0], [], [0, "#fff"], [1, "#001"]), still, 0, 0)).not.toBe(inkKey(one, still, 0, 0)!);
    expect(inkKey({} as any, still, 0, 0)).toBeNull();
  });

  test("a round fade that only grows brighter keeps its colors", () => {
    const dim = roundFade(gradient([5, 6, 5, 6], [0, 20], [0, "rgba(10, 20, 30, 0.2)"], [1, "rgba(10, 20, 30, 0)"]))!;
    const bright = roundFade(gradient([5, 6, 5, 6], [0, 20], [0, "rgba(10, 20, 30, 0.8)"], [1, "rgba(10, 20, 30, 0)"]))!;
    expect(dim.key).toBe(bright.key);
    expect([dim.alpha, bright.alpha]).toEqual([0.2, 0.8]);
    expect([dim.x, dim.y, dim.radius]).toEqual([5, 6, 20]);
  });

  test("a straight one, and one off its middle are painted", () => {
    expect(roundFade(gradient([0, 0, 10, 0], [], [0, "#fff"]))).toBeNull();
    expect(roundFade(gradient([5, 5, 6, 5], [0, 20], [0, "#fff"]))).toBeNull();
  });

  test("one that starts further out has its first color up to there", () => {
    const ring = roundFade(gradient([5, 5, 5, 5], [5, 20], [0, "#fff"], [1, "rgba(255, 255, 255, 0)"]))!;
    expect(ring.radius).toBe(20);
    expect(ring.stops.map(([where]) => where)).toEqual([0.25, 1]);
  });

  const said = (m: Matrix, ...commands: [string, number[]][]) => { const path = new Path(); for (const [name, args] of commands) path.add(name as any, m, args); return path; };

  test("a path that is one line is told to be, with the dot rain begins it with", () => {
    expect(lineOf(said(at(10, 0, 2), ["moveTo", [1, 2]], ["lineTo", [1, 2]], ["lineTo", [4, 6]]))).toEqual({ x: 12, y: 4, toX: 18, toY: 12 });
    expect(lineOf(said(still, ["moveTo", [0, 0]], ["lineTo", [5, 0]], ["lineTo", [5, 5]]))).toBeNull();
    expect(lineOf(said(still, ["moveTo", [0, 0]], ["lineTo", [0, 0]]))).toBeNull();
    expect(lineOf(said(still, ["moveTo", [0, 0]], ["lineTo", [5, 0]], ["closePath", []]))).toBeNull();
  });

  test("the ground a boss marks is told to be a slice, a ring or a turned rect", () => {
    const cone = said(at(10, 20, 2), ["moveTo", [5, 5]], ["arc", [5, 5, 30, 0.5, 1.5]], ["closePath", []]);
    expect(sliceOf(cone)).toEqual({ x: 20, y: 30, radius: 60, angle: 1, half: 0.5 });
    expect([ringOf(cone), boxOf(cone), circleOf(cone), lineOf(cone)]).toEqual([null, null, null, null]);
    // (one that does not begin in its middle is something else)
    expect(sliceOf(said(still, ["moveTo", [0, 0]], ["arc", [5, 5, 30, 0.5, 1.5]], ["closePath", []]))).toBeNull();
    const path = said(at(10, 20, 2), ["arc", [5, 5, 30, 0, Math.PI * 2]]);
    path.add("arc", at(10, 20, 2), [5, 5, 12, 0, Math.PI * 2, true]);
    expect(ringOf(path)).toEqual({ x: 20, y: 30, radius: 60, hole: 24 });
    const box = boxOf(said(at(10, 20, 2), ["moveTo", [0, 0]], ["lineTo", [3, 4]], ["lineTo", [-5, 10]], ["lineTo", [-8, 6]], ["closePath", []]))!;
    expect([box.w, box.h, box.m.e, box.m.f]).toEqual([10, 20, 10, 20]);
    expect(box.m.a).toBeCloseTo(0.6);
    expect(box.m.d).toBeCloseTo(0.6);
    expect(boxOf(said(still, ["moveTo", [0, 0]], ["lineTo", [9, 0]], ["lineTo", [12, 5]], ["lineTo", [3, 5]], ["closePath", []]))).toBeNull();
  });

  test("so is a whole circle, not a part of one nor a flat one", () => {
    expect(circleOf(said(at(10, 20, 2), ["arc", [1, 2, 3, 0, Math.PI * 2]]))).toEqual({ x: 12, y: 24, radius: 6 });
    expect(circleOf(said(still, ["arc", [1, 2, 3, 0, Math.PI]]))).toBeNull();
    expect(circleOf(said({ ...still, d: 0.5 }, ["arc", [1, 2, 3, 0, Math.PI * 2]]))).toBeNull();
  });

  test("a pattern's picture, and the part of it a rect shows", () => {
    const image = canvas(64, 64), pattern = followPattern({ setTransform() {} } as any, image, "repeat");
    pattern.setTransform({ a: 2, b: 0, c: 0, d: 2, e: 10, f: 20 });
    expect(tileOf(pattern, 10, 20, 100, 50)).toEqual({ image, part: [0, 0, 50, 25] });
    pattern.setTransform({ a: 1, b: 0.5, c: 0, d: 1, e: 0, f: 0 });
    expect(tileOf(pattern, 0, 0, 10, 10)).toBeNull();
    expect(tileOf("#fff", 0, 0, 10, 10)).toBeNull();
  });
});

describe("what is drawn is sent in one go", () => {
  const made = () => { const c = card(), batch = new Batch(c.gl, { width: 800, height: 600 }); return { ...c, batch }; };
  const put = (batch: Batch, x: number, operation: GlobalCompositeOperation = "source-over", texture: any = null) => batch.add(still, x, 0, 10, 10, 1, operation, false, texture, 0, 0, 10, 10, false);

  test("hundreds in one call, in their order", () => {
    const { batch, all } = made();
    for (let i = 0; i < 700; i++) put(batch, i);
    batch.flush();
    expect(all("drawArraysInstanced").map((a) => a[3])).toEqual([700]);
    const numbers = all("bufferData").at(-1)![1] as Float32Array;
    expect([numbers[0], numbers[13], numbers[13 * 699]]).toEqual([0, 1, 699]);
  });

  test("light goes along, another way to lay it over does not", () => {
    const { batch, all } = made();
    put(batch, 0);
    put(batch, 1, "lighter");
    put(batch, 2, "multiply");
    put(batch, 3);
    batch.flush();
    expect(all("drawArraysInstanced").map((a) => a[3])).toEqual([2, 1, 1]);
    expect([layingOf("lighter"), layingOf("destination-out"), layingOf("xor")]).toEqual(["over", "out", "over"]);
  });

  test("a ninth texture begins another call", () => {
    const { batch, all } = made();
    const textures = Array.from({ length: 9 }, (_, i) => ({ i }));
    for (const texture of textures) { put(batch, 0, "source-over", texture); put(batch, 1, "source-over", texture); }
    batch.flush();
    expect(all("drawArraysInstanced").map((a) => a[3])).toEqual([16, 2]);
  });

  test("what is moved by a part of a pixel is sent by itself, with how far", () => {
    const { batch, all } = made();
    put(batch, 0);
    batch.move(0, 0);
    put(batch, 1);
    batch.move(0.25, -0.5);
    put(batch, 2);
    batch.flush();
    expect(all("drawArraysInstanced").map((a) => a[3])).toEqual([2, 1]);
    const moved = all("uniform2f").map((a) => a.slice(1)).filter(([x]) => x !== 800);
    expect(moved).toEqual([[0, 0], [0.25, -0.5]]);
  });

  test("a layer is drawn on by itself, and light added to it makes it no less see-through", () => {
    const { batch, all } = made(), layer = { framebuffer: "layer" as any, width: 400, height: 300, clear: true };
    put(batch, 0);
    batch.onto(layer);
    put(batch, 1);
    put(batch, 2, "lighter");
    batch.onto(null);
    put(batch, 3);
    batch.flush();
    expect(all("drawArraysInstanced").map((a) => a[3])).toEqual([1, 1, 1, 1]);
    expect(all("bindFramebuffer").map((a) => a[1])).toEqual([null, "layer", "layer", null]);
    expect(all("viewport").map((a) => a.slice(2))).toEqual([[800, 600], [400, 300], [400, 300], [800, 600]]);
  });

  test("nothing added draws nothing, and what was dropped is not drawn", () => {
    const { batch, all } = made();
    batch.flush();
    put(batch, 0);
    batch.drop();
    batch.flush();
    expect(all("drawArraysInstanced")).toEqual([]);
  });
});

describe("pictures on the graphics card", () => {
  const made = () => { const c = card(); let flushed = 0; const pictures = new Pictures(c.gl, () => flushed++); pictures.begin(); return { ...c, pictures, flushed: () => flushed }; };

  test("one is sent once, and small ones share a page", () => {
    const { pictures } = made(), a = canvas(), b = canvas();
    const first = pictures.of(a, 16, 16)!, second = pictures.of(b, 16, 16)!;
    pictures.begin();
    pictures.of(a, 16, 16);
    expect(pictures.uploads).toBe(2);
    expect(second.texture).toBe(first.texture);
    expect([first.x, second.x]).toEqual([0, 16]);
  });

  test("one that was drawn on again is sent again, to the same place", () => {
    const { pictures, flushed } = made(), a = canvas();
    const { x, y } = pictures.of(a, 16, 16)!;
    a.getContext("2d").putImageData();
    // (it was drawn in this frame as it was: that has to be on the screen first)
    expect(pictures.of(a, 16, 16)).toMatchObject({ x, y });
    expect([pictures.uploads, flushed()]).toEqual([2, 1]);
    pictures.begin();
    a.getContext("2d").fillRect();
    a.getContext("2d").fillRect();
    pictures.of(a, 16, 16);
    expect([pictures.uploads, flushed()]).toEqual([3, 1]);
  });

  test("a large one has a texture of its own", () => {
    const { pictures } = made();
    const small = pictures.of(canvas(), 16, 16)!, large = pictures.of(canvas(ON_PAGE + 1, 8), ON_PAGE + 1, 8)!;
    expect(large.texture).not.toBe(small.texture);
    expect([large.x, large.y]).toEqual([0, 0]);
  });

  test("full pages are filled anew, and what lay there is sent again", () => {
    const { pictures } = made(), first = canvas(512, 512);
    pictures.of(first, 512, 512);
    // (16 to a page, 4 pages)
    for (let i = 0; i < 64; i++) { pictures.begin(); pictures.of(canvas(512, 512), 512, 512); }
    expect(pictures.uploads).toBe(65);
    pictures.of(first, 512, 512);
    expect(pictures.uploads).toBe(66);
  });

  test("one that may not be read is refused once and drawn no more", () => {
    const { gl } = card();
    let tries = 0;
    const strict = new Proxy(gl, { get: (on, name) => (name === "texSubImage2D" ? () => { tries++; throw new Error("tainted"); } : (on as any)[name]) });
    const pictures = new Pictures(strict, () => {}), a = canvas(), warn = console.warn;
    console.warn = () => {};
    try { expect([pictures.of(a, 16, 16), pictures.of(a, 16, 16)]).toEqual([null, null]); } finally { console.warn = warn; }
    expect(tries).toBe(1);
  });

  test("a shape is worth keeping when it is asked for in two frames in a row", () => {
    const { pictures } = made();
    expect(pictures.worth("a")).toBe(false);
    pictures.begin();
    expect(pictures.worth("a")).toBe(true);
    pictures.keep("a", canvas(), 16, 16);
    expect(pictures.stamp("a")).not.toBeNull();
    pictures.begin();
    pictures.begin();
    expect(pictures.worth("b")).toBe(false);
  });

  test("a round fade's colors are painted once, until their row goes to another", () => {
    const { pictures } = made();
    let painted = 0;
    const draw = () => { painted++; return canvas(256, 1); };
    expect([pictures.fade("a", draw).row, pictures.fade("b", draw).row, pictures.fade("a", draw).row]).toEqual([0, 1, 0]);
    expect(painted).toBe(2);
    for (let i = 0; i < 127; i++) pictures.fade(`more ${i}`, draw);
    expect(pictures.fade("a", draw).row).toBe(1);
    expect(painted).toBe(130);
  });
});

describe("the layers a frame is drawn on", () => {
  test("each is as large as the canvas, the lifted ground half that, and made anew when it has another size", () => {
    const { gl, all } = card(), size = { width: 801, height: 600 }, layers = new Layers(gl, size);
    const scene = layers.get("scene"), lift = layers.get("lift");
    expect([scene.width, scene.height, scene.clear, lift.width, lift.height, lift.clear]).toEqual([801, 600, false, 401, 300, true]);
    expect(layers.get("scene")).toBe(scene);
    size.width = 900;
    expect(layers.get("scene").width).toBe(900);
    expect(all("deleteTexture")).toEqual([[scene.texture]]);
  });

  test("two are swapped by name", () => {
    const layers = new Layers(card().gl, { width: 10, height: 10 }), scene = layers.get("scene"), spare = layers.get("spare");
    layers.swap("scene", "spare");
    expect([layers.get("scene"), layers.get("spare")]).toEqual([spare, scene]);
  });
});

describe("a band of wind", () => {
  test("goes to both sides of its line, a pixel past its edges", () => {
    const into = new Float32Array(16);
    corners(at(10, 0, 2), [0, 5], [0, 0], [0, 0], [1, 2], 2, 1, into);
    expect([...into]).toEqual([10, -3, -3, 2, 10, 3, 3, 2, 20, -5, -5, 4, 20, 5, 5, 4]);
  });
});

describe("the dead see the world as the page's filters show it", () => {
  const through = (t: readonly number[], [r, g, b]: number[]) => [0, 3, 6].map((i) => t[i]! * r! + t[i + 1]! * g! + t[i + 2]! * b!);

  test("grey stays grey when it is turned or strengthened", () => {
    for (const table of [hueRotate(185), saturate(2.2)]) for (const v of through(table, [0.5, 0.5, 0.5])) expect(v).toBeCloseTo(0.5, 2);
  });

  test("a filter of nothing does nothing", () => {
    for (const table of [hueRotate(0), saturate(1), sepia(0)]) for (const [i, v] of through(table, [0.2, 0.4, 0.6]).entries()) expect(v).toBeCloseTo([0.2, 0.4, 0.6][i]!, 5);
  });
});
