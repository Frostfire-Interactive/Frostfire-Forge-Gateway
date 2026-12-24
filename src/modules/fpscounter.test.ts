import { afterAll, expect, test } from "bun:test";
import { countFrame, toggleFps } from "../webserver/public/js/core/fpscounter";
import { parseBindings } from "../webserver/public/js/core/keybinds";

const page = (globalThis as any).document, counter = { textContent: "", style: { display: "none" } };
(globalThis as any).document = { getElementById: () => counter };
afterAll(() => { (globalThis as any).document = page; });

test("it counts the frames drawn while it is shown, twice a second", () => {
  countFrame(1000);
  expect(counter.textContent).toBe("");
  toggleFps();
  expect(counter.style.display).toBe("block");
  for (let frame = 0; frame <= 30; frame++) countFrame(5000 + frame * 1000 / 60);
  expect(counter.textContent).toBe("60 FPS");
  for (let frame = 1; frame <= 15; frame++) countFrame(5500 + frame * 1000 / 30);
  expect(counter.textContent).toBe("30 FPS");
  toggleFps();
  expect([counter.style.display, counter.textContent]).toEqual(["none", ""]);
});

test("a player who put another action on F2 before keeps it there", () => {
  const bindings = parseBindings(JSON.stringify({ mount: "F2" }));
  expect(bindings.mount).toBe("F2");
  expect(bindings.fps).not.toBe("F2");
});
