import { expect, test } from "bun:test";

const source = (file: string) => Bun.file(new URL(`../webserver/public/js/core/${file}`, import.meta.url)).text();

test("an admin's warps, in the game and on the world map, load the ground first and never cover the screen", async () => {
  const events = await source("events.ts"), map = await source("worldmap.ts"), warp = await source("clickwarp.ts");
  expect(events.match(/void clickWarp\(Math\.floor\(worldX\), Math\.floor\(worldY\)\);/g)).toHaveLength(2);
  expect(map).toContain("void clickWarp(spot.x, spot.y);");
  for (const file of [events, map]) expect(file).not.toContain("TELEPORTXY");
  for (const file of [events, map, warp]) expect(file.toLowerCase()).not.toContain("warpfade");
  expect(warp.indexOf("await bringGround(")).toBeLessThan(warp.indexOf('type: "TELEPORTXY"'));
});

test("ground loaded for a warp is not faded in, and is kept until the view is there", async () => {
  const renderer = await source("renderer.ts"), bring = renderer.slice(renderer.indexOf("export async function bringGround"));
  expect(bring.slice(0, bring.indexOf("requestChunks("))).toContain("chunkLoadTimes.set(key, -Infinity)");
  expect(renderer).toContain("!warpKeys.has(chunkKey)");
});

test("a right-click on the world map warps without a key held, and over the game after players, NPCs and creatures had it", async () => {
  const map = await source("worldmap.ts"), menu = map.slice(map.indexOf('addEventListener("contextmenu"'));
  expect(menu.slice(0, menu.indexOf("});"))).toContain("warpTo(e.clientX, e.clientY);");
  expect(menu.slice(0, menu.indexOf("});"))).not.toContain("ctrlKey");
  const events = await source("events.ts"), menus = events.indexOf("if (openWorldMenu(event, worldX, worldY)) return;"), on = events.indexOf("if (warpOnMap(event.clientX, event.clientY)) return;");
  expect(menus > 0 && on > menus && on < events.indexOf("void clickWarp(")).toBe(true);
});
