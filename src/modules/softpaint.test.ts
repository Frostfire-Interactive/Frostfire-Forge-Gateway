// Safari's canvas has no filter, so soft edges, lighter pictures and gray ones are made without it (core/softpaint.ts, core/graycopy.ts).
// This finds where that looks different from the filter, in Chrome, which has one.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { findChrome, launchChrome } from "./maprender/chrome";
import type { PageDriver } from "./maprender/driver";
import { startHarness } from "./maprender/server";

/** So far apart (of 255) two pictures may be: both round. */
const NEAR = 4;
/** A full-color picture's: Chrome blurs by a quick average of what lies round a pixel, which is this far off at a hard edge. */
const NEAR_PICTURE = 20;
const chrome = findChrome();

(chrome ? describe : describe.skip)("made without the filter", () => {
  let page: Awaited<ReturnType<typeof startHarness>>, driver: PageDriver;
  beforeAll(async () => {
    page = await startHarness(0, "softpaint.ts");
    driver = await launchChrome(chrome!);
    await driver.open(page.url);
  }, 60_000);
  afterAll(async () => { await driver?.close(); page?.stop(); });

  test("it looks as with it", async () => {
    const far: Record<string, number> = {};
    for (const name of await driver.evaluate<string[]>("window.__cases")) far[name] = await driver.evaluate<number>(`window.__far(${JSON.stringify(name)})`);
    expect(Object.keys(far).length).toBeGreaterThan(7);
    expect(Object.fromEntries(Object.entries(far).filter(([name, by]) => !(by <= (name.startsWith("a picture") ? NEAR_PICTURE : NEAR))))).toEqual({});
  });
});

test("the game client uses a canvas' filter in one place: where it is asked for first", async () => {
  const core = new URL("../webserver/public/js/core/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const found: string[] = [];
  for await (const file of new Glob("*.ts").scan(core)) {
    // (a page element's style.filter is another thing: Safari has that)
    if (/(?<!style)\.filter\s*=\s*["'`](?!none)/.test(await Bun.file(`${core}/${file}`).text())) found.push(file);
  }
  expect(found).toEqual(["softpaint.ts"]);
});
