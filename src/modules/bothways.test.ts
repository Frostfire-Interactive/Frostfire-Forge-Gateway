// WebGPU draws what WebGL does: the same made-up part of a world, drawn both ways in Chrome (maprender/bothways.ts), is the same
// picture. The shaders are written twice (glmap/shaders.ts and wgsl.ts, glworld's and its wgsl.ts): this finds where they differ.
// It needs a graphics card; where there is none it is left out.
//
// BOTH_WAYS_PICTURES: a folder in which to keep the pictures, to look at them.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { findChrome, launchChrome } from "./maprender/chrome";
import type { PageDriver } from "./maprender/driver";
import { startHarness } from "./maprender/server";

const NAMES = ["day", "wind, between pixels", "snow by night", "deep snow", "dead", "ghost"];
/** A pixel is another one when a channel is this far off. (Cards round differently, and so do the two ways to them.) */
const FAR = 12;
/** So many of the 786,432 may be: an edge falls to one side or the other of a pixel's middle. */
const MOST = 400;

const chrome = findChrome();
const keep = process.env.BOTH_WAYS_PICTURES;

(chrome ? describe : describe.skip)("the world drawn with WebGL and with WebGPU", () => {
  let page: Awaited<ReturnType<typeof startHarness>>, driver: PageDriver;
  const drawn: Record<string, Record<string, Uint8Array>> = { webgl: {}, webgpu: {} };
  const errors: Record<string, string[]> = {};
  let regained: Uint8Array;
  const marks: Record<string, { pixels: string; marked: number; painted: number; ms: number }> = {};
  const cuts: Record<string, { far: number; shown: number; painted: number }> = {};
  let way = "";

  const draw = async (name: string) => Uint8Array.from(Buffer.from(await driver.evaluate<string>(`window.__draw(${JSON.stringify(name)})`), "base64"));

  beforeAll(async () => {
    page = await startHarness(0, "bothways.ts");
    driver = await launchChrome(chrome!, true);
    for (const renderer of ["webgpu", "webgl"]) {
      await driver.open(`${page.url}?renderer=${renderer}`);
      const reached = await driver.evaluate<string>("window.__way");
      if (renderer === "webgpu") way = reached;
      if (way !== "webgpu") return;
      for (const name of NAMES) {
        drawn[renderer]![name] = await draw(name);
        if (keep) await Bun.write(`${keep}/${renderer}-${name.replace(/\W+/g, "-")}.png`, Buffer.from((await driver.evaluate<string>("window.__picture")).split(",")[1]!, "base64"));
      }
      marks[renderer] = await driver.evaluate("window.__marks()");
      if (keep) for (const i of [0, 1]) await Bun.write(`${keep}/${renderer}-marks-${i}.png`, Buffer.from((await driver.evaluate<string>(`window.__pictures[${i}]`)).split(",")[1]!, "base64"));
      cuts[renderer] = await driver.evaluate("window.__cuts()");
      if (keep) for (const i of [0, 1]) await Bun.write(`${keep}/${renderer}-cuts-${i}.png`, Buffer.from((await driver.evaluate<string>(`window.__pictures[${i}]`)).split(",")[1]!, "base64"));
      if (renderer === "webgpu") {
        await driver.evaluate("window.__lose()");
        regained = await draw(NAMES[0]!);
      }
      errors[renderer] = await driver.evaluate<string[]>("window.__errors");
    }
  }, 60_000);

  afterAll(async () => {
    await driver?.close();
    page?.stop();
  });

  test("neither way says that anything is wrong", () => {
    if (way !== "webgpu") return console.warn(`(left out: Chrome reaches the card by ${way || "nothing"})`);
    expect(errors).toEqual({ webgpu: [], webgl: [] });
  });

  test("a card that was lost and is back draws as before", () => {
    if (way === "webgpu") expect(Buffer.compare(regained, drawn.webgpu![NAMES[0]!]!)).toBe(0);
  });

  test("the light and the weather leave the letters at the feet as they are, and not who stands in front of them", () => {
    if (way !== "webgpu") return;
    for (const renderer of ["webgl", "webgpu"]) {
      const at = (x: number) => [...drawn[renderer]!["snow by night"]!.subarray((370 * 1024 + x) * 4, (370 * 1024 + x) * 4 + 3)];
      expect(at(490)).toEqual([255, 255, 255]);
      expect(Math.min(...at(510))).toBeLessThan(200);
    }
  });

  test("the ground a boss marks is drawn by the card itself, the same both ways", () => {
    if (way !== "webgpu") return;
    const [a, b] = [marks.webgl!, marks.webgpu!].map(({ pixels }) => Buffer.from(pixels, "base64"));
    let far = 0;
    for (let i = 0; i < a!.length; i += 4) if (Math.max(Math.abs(a![i]! - b![i]!), Math.abs(a![i + 1]! - b![i + 1]!), Math.abs(a![i + 2]! - b![i + 2]!)) > FAR) far++;
    if (keep) console.log({ far, marks: Object.values(marks).map(({ marked, painted, ms }) => ({ marked, painted, ms })) });
    expect(far).toBeLessThan(MOST);
    for (const { marked, painted } of [marks.webgl!, marks.webgpu!]) {
      expect(marked).toBeGreaterThan(20_000);
      expect(painted).toBe(0);
    }
  });

  test("a particle cut to a shape and turned is drawn by the card itself, as a canvas would", () => {
    if (way !== "webgpu") return;
    if (keep) console.log(cuts);
    for (const renderer of ["webgl", "webgpu"]) {
      expect(cuts[renderer]!.shown).toBeGreaterThan(8_000);
      expect(cuts[renderer]!.far).toBeLessThan(MOST);
      expect(cuts[renderer]!.painted).toBe(0);
    }
  });

  for (const name of NAMES) {
    test(name, () => {
      if (way !== "webgpu") return;
      const a = drawn.webgl![name]!, b = drawn.webgpu![name]!;
      let far = 0, shown = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!)) > FAR) far++;
        if (a[i]! + a[i + 1]! + a[i + 2]! > 30) shown++;
      }
      if (keep) console.log(`${name}: ${far} pixels differ, ${shown} are not black`);
      expect(shown).toBeGreaterThan(100_000);
      expect(far).toBeLessThan(MOST);
    });
  }
});

(chrome ? describe : describe.skip)("where WebGPU fails, WebGL steps in", () => {
  let page: Awaited<ReturnType<typeof startHarness>>, driver: PageDriver;
  let has = false;
  const open = async (query: string) => {
    await driver.open(`${page.url}${query}`);
    return driver.evaluate<string>("window.__way");
  };
  /** Whether the page came back with WebGL, and draws. */
  const cameBack = async () => {
    for (let i = 0; i < 200; i++) {
      const way = await driver.evaluate<string>('location.search.includes("renderer=webgl") ? window.__way : ""').catch(() => "");
      if (way) return way;
      await Bun.sleep(50);
    }
    return "it did not";
  };

  beforeAll(async () => {
    page = await startHarness(0, "bothways.ts");
    driver = await launchChrome(chrome!, true);
    has = (await open("")) === "webgpu";
    if (!has) console.warn("(left out: Chrome does not reach the card by WebGPU)");
  }, 60_000);

  afterAll(async () => {
    await driver?.close();
    page?.stop();
  });

  for (const how of ["none", "no card", "silent", "refuses"]) {
    test(`from the start: ${how}`, async () => {
      if (!has) return;
      expect(await open(`?fails=${encodeURIComponent(how)}`)).toBe("webgl");
      expect(await driver.evaluate<string>("location.search")).not.toContain("renderer");
      expect((await driver.evaluate<string>('window.__draw("day")')).length).toBeGreaterThan(1000);
    }, 30_000);
  }

  test("where there is no WebGL either, it is the 2D canvas that does", async () => {
    await driver.open(`${page.url}?fails=both`);
    let asked = "";
    for (let i = 0; i < 100 && !asked.includes("renderer=desktop"); i++) {
      asked = await driver.evaluate<string>("location.search").catch(() => "");
      await Bun.sleep(50);
    }
    expect(asked).toContain("renderer=desktop");
    await driver.evaluate("sessionStorage.clear()");
  }, 30_000);

  test("a card that is lost and stays away", async () => {
    if (!has) return;
    expect(await open("?fails=stays+away")).toBe("webgpu");
    await driver.evaluate("window.__lose(), 0");
    expect(await cameBack()).toBe("webgl");
  }, 30_000);

  test("a card that is lost time and again", async () => {
    if (!has) return;
    await driver.evaluate("sessionStorage.clear()");
    expect(await open("")).toBe("webgpu");
    await driver.evaluate("window.__lose()");
    await driver.evaluate("window.__lose()");
    expect(await driver.evaluate<string>("window.__way")).toBe("webgpu");
    await driver.evaluate("window.__lose(), 0");
    expect(await cameBack()).toBe("webgl");
  }, 30_000);

  test("a card that is told something wrong in every frame", async () => {
    if (!has) return;
    await driver.evaluate("sessionStorage.clear()");
    expect(await open("")).toBe("webgpu");
    await driver.evaluate("window.__complain()");
    expect(await cameBack()).toBe("webgl");
  }, 30_000);

  test("WebGL that is lost and does not come back has the page loaded anew", async () => {
    if (!has) return;
    expect(await open("?renderer=webgl")).toBe("webgl");
    await driver.evaluate("window.__same = true, window.__lose(), 0");
    let anew = false;
    for (let i = 0; i < 300 && !anew; i++) {
      await Bun.sleep(50);
      anew = await driver.evaluate<boolean>("!window.__same && !!window.__way").catch(() => false);
    }
    expect(anew).toBe(true);
    expect(await driver.evaluate<string>("window.__way")).toBe("webgl");
    expect((await driver.evaluate<string>('window.__draw("day")')).length).toBeGreaterThan(1000);
    await driver.evaluate("sessionStorage.clear()");
  }, 30_000);
});
