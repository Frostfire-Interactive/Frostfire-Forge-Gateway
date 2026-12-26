import { expect, test } from "bun:test";
import { notchSide } from "../webserver/public/js/core/notch.ts";

const read = async (path: string) => (await Bun.file(new URL(`../webserver/public/${path}`, import.meta.url)).text()).replace(/\r/g, "");

test("the specialization entry is grey, and cannot be tapped, for as long as its window cannot be opened", async () => {
  const code = await read("js/core/mobileui.ts"), css = await read("css/game.css");
  expect(await read("game.html")).toContain('<button class="radial-item" data-action="subclass"');
  expect(code).toContain("disabled = !canOpenSubclasses()");
  // (asked anew each time the menu is opened: a level may have been gained since)
  expect(code.slice(code.indexOf("function openRadialMenu"), code.indexOf("function closeRadialMenu"))).toContain("greyOutClosed();");
  expect(css).toMatch(/\.radial-item:disabled \{\n  filter: grayscale\(1\)/);
  expect(css).not.toMatch(/\.radial-item:(hover|active) \{/);
});

test("what stands at the height of an iPhone's notch begins beside it: the chat button, the chat, the buffs, the party, the minimap and the quests", async () => {
  const css = await read("css/game.css"), touch = css.slice(css.indexOf("--mobile-chat-left:"));
  expect(touch).toStartWith("--mobile-chat-left: max(8px, var(--notch-left, 0px));");
  const rule = (id: string) => touch.slice(touch.indexOf(`  ${id} {\n`)).split("}")[0]!;
  for (const id of ["#mobile-chat-btn", "#mobile-chat", "#mobile-chat-peek"]) expect(rule(id)).toMatch(/left: [^;]*var\(--mobile-chat-left\)/);
  expect(css).toContain("left: var(--mobile-chat-left) !important;");
  expect(css).toContain(":root { --minimap-right: max(8px, var(--notch-right, 0px)); }");
  expect(css).toMatch(/body\.mobile-landscape #minimap-container \{[^}]*right: var\(--minimap-right\);/);
  expect(css).toMatch(/--buffs-right: calc\(var\(--minimap-right\) \+ 182px \* var\(--minimap-scale, 1\) \+ 8px\);[^}]*right: var\(--buffs-right\);/);
  expect(css).toMatch(/body\.mobile-landscape #quest-tracker \{[^}]*right: calc\(var\(--minimap-right\) \+/);
});

test("only the side the notch is on is given its room", async () => {
  expect([90, -90, 270, 0, 180].map(notchSide)).toEqual(["left", "right", "right", null, null]);
  const css = await read("css/game.css");
  expect(css).toContain(":root.notch-left { --notch-left: env(safe-area-inset-left, 0px); }");
  expect(css).toContain(":root.notch-right { --notch-right: env(safe-area-inset-right, 0px); }");
});
