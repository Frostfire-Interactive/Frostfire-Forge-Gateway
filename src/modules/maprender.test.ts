// The map render test: the game's own map renderer, on a WebGL canvas as computers and as phones draw it and on a 2D canvas, draws a small fixture map into the game's own
// canvases in a real browser (maprender/harness.ts), and the test looks at what the browser shows. It catches a map that
// is not on the screen however it went missing: covered by another canvas, a draw the graphics card refused, a module
// that failed to load.
//
// MAP_RENDER_BROWSERS: the browsers to run it in, comma separated (chrome, safari); chrome when not set.
// MAP_RENDER_REQUIRED=1: a browser that is not on this machine fails the test instead of skipping it (the release
// workflow sets it, so a missing Chrome cannot pass unnoticed). Safari still runs when asked for here, but not in the
// release workflow: it failed there.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { findChrome, launchChrome } from "./maprender/chrome";
import { findSafariDriver, launchSafari } from "./maprender/safari";
import type { PageDriver } from "./maprender/driver";
import { startHarness } from "./maprender/server";

type RGB = [number, number, number];

const TOLERANCE = 8;
const READY_WITHIN = 20_000;
// (SwiftShader is no graphics card: with "webgpu" it is WebGL that has to step in)
const RENDERERS = ["webgl", "mobile", "desktop", "webgpu"] as const;

const BROWSERS: Record<string, { find: () => string | null; launch: (path: string) => Promise<PageDriver> }> = {
  chrome: { find: findChrome, launch: launchChrome },
  safari: { find: findSafariDriver, launch: launchSafari },
};

const wanted = (process.env.MAP_RENDER_BROWSERS ?? "chrome").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
const required = process.env.MAP_RENDER_REQUIRED === "1";

async function waitForReady(driver: PageDriver): Promise<void> {
  const deadline = Date.now() + READY_WITHIN;
  while (Date.now() < deadline) {
    if (await driver.evaluate<boolean>("window.__mapReady === true")) return;
    await Bun.sleep(100);
  }
  throw new Error(`${driver.name}: the page did not finish drawing within ${READY_WITHIN / 1000} s`);
}

/** Each point's name where the screen does not show its color, with what it shows. */
function mismatches(renderer: string, points: Record<string, [number, number]>, colors: Record<string, RGB>, seen: number[][]): string[] {
  return Object.keys(points).flatMap((name, i) => {
    const [r, g, b] = seen[i];
    const want = colors[name];
    const off = Math.max(Math.abs(r - want[0]), Math.abs(g - want[1]), Math.abs(b - want[2]));
    const [x, y] = points[name];
    return off > TOLERANCE ? [`${renderer}: ${name} at (${x}, ${y}) is rgb(${r}, ${g}, ${b}), expected rgb(${want.join(", ")})`] : [];
  });
}

test("MAP_RENDER_BROWSERS names only browsers this test knows", () => {
  expect(wanted.filter((name) => !(name in BROWSERS))).toEqual([]);
});

for (const name of wanted.filter((name) => name in BROWSERS)) {
  const browser = BROWSERS[name];
  const path = browser.find();

  if (!path) {
    if (required) {
      test(`${name} is on this machine (MAP_RENDER_REQUIRED=1)`, () => {
        throw new Error(`${name} was not found, and MAP_RENDER_REQUIRED=1 says the map render test must run in it`);
      });
    } else {
      test.skip(`the map renders in ${name} (not on this machine)`, () => {});
    }
    continue;
  }

  describe(`the map renders in ${name}`, () => {
    let harness: Awaited<ReturnType<typeof startHarness>>;
    let driver: PageDriver;

    beforeAll(async () => {
      harness = await startHarness();
      driver = await browser.launch(path);
    }, 60_000);

    afterAll(async () => {
      await driver?.close();
      harness?.stop();
    });

    for (const renderer of RENDERERS) {
      test(`with the ${renderer} renderer`, async () => {
        await driver.open(`${harness.url}?renderer=${renderer}`);
        await waitForReady(driver);
        expect(await driver.evaluate<string[]>("window.__mapErrors")).toEqual([]);

        const points = await driver.evaluate<Record<string, [number, number]>>("window.__mapPoints");
        const colors = await driver.evaluate<Record<string, RGB>>("window.__mapColors");
        const look = async (when: string) => {
          const shot = await driver.screenshot();
          const seen = await driver.evaluate<number[][]>(`window.__pixels(${JSON.stringify(shot)}, ${JSON.stringify(Object.values(points))})`);
          expect(mismatches(`${renderer}${when}`, points, colors, seen)).toEqual([]);
        };
        await look("");
        await driver.evaluate("window.__mapReady = false, void window.__loseContext()");
        await waitForReady(driver);
        expect(await driver.evaluate<string[]>("window.__mapErrors")).toEqual([]);
        await look(", after the graphics card was lost,");
      }, 60_000);
    }
  });
}
