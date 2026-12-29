import { afterAll, beforeEach, expect, test } from "bun:test";
import { drawGuard } from "../webserver/public/js/core/pressguard";

const had = (globalThis as any).window, listeners: Record<string, Array<(event: any) => void>> = {};
(globalThis as any).window = { addEventListener: (type: string, run: (event: any) => void) => (listeners[type] ??= []).push(run) };
const inside = {}, fire = (type: string, target: unknown = inside) => { for (const run of listeners[type] ?? []) run({ target }); };
let draws = 0;
const mayDraw = drawGuard(() => ({ contains: (node: unknown) => node === inside }) as any, () => { draws++; });
afterAll(() => { (globalThis as any).window = had; });
beforeEach(() => { draws = 0; });

test("a window is not drawn anew while something in it is pressed, and once after that", async () => {
  expect(mayDraw()).toBe(true);
  fire("pointerdown");
  expect([mayDraw(), mayDraw()]).toEqual([false, false]);
  fire("pointerup");
  expect(draws).toBe(0);
  await Bun.sleep(100);
  expect(draws).toBe(1);
  expect(mayDraw()).toBe(true);
});

test("a press outside the window holds nothing up, and a click lets go at once", () => {
  fire("pointerdown", {});
  expect(mayDraw()).toBe(true);
  fire("pointerdown");
  fire("pointerup");
  fire("click");
  expect(mayDraw()).toBe(true);
});
