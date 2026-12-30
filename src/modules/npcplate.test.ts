import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { setPlateSize } from "../webserver/public/js/core/namesize.ts";
import { drawUnderFeet, titleLine } from "../webserver/public/js/core/npcplate.ts";

// The guild of a player, the title of a creature, and the name and title of an NPC, under the feet in the letters of the plate over the head.

// The lines are drawn on images that are kept (nameplatecache.ts) and stamped: a stand-in page remembers what is on each.
const page = globalThis as any;
const realDocument = page.document;
const written = new Map<any, { text: string; font: string; fill: string; x: number; y: number }>();
page.document = { createElement: () => {
  const canvas: any = { width: 0, height: 0 };
  const ctx: any = { scale() {}, strokeText() {}, measureText: (text: string) => ({ width: text.length * 7, actualBoundingBoxAscent: 11, actualBoundingBoxDescent: 3 }),
    fillText(text: string, x: number, y: number) { written.set(canvas, { text, font: ctx.font, fill: ctx.fillStyle, x, y }); } };
  canvas.getContext = () => ctx;
  return canvas;
} };
afterAll(() => { page.document = realDocument; });

function drawn(title: string | null, zoom = 1, name?: string | null) {
  const out: Array<[string, number, number, string, string]> = [];
  let left = 0, top = 0, scale = 1;
  const ctx: any = { save() {}, restore() {}, translate(x: number, y: number) { left = x; top = y; }, scale(k: number) { scale = k; },
    getTransform: () => ({ a: zoom * scale, b: 0, c: 0, d: zoom * scale, e: left * zoom, f: top * zoom }),
    drawImage(canvas: any, x: number, y: number) { const w = written.get(canvas)!; out.push([w.text, left + (x + w.x) * scale, top + (y + w.y) * scale, w.font, w.fill]); } };
  drawUnderFeet(ctx, title, 100, 189, zoom, name);
  return out;
}

describe("drawUnderFeet", () => {
  test("is as big on the screen at every zoom, from the same place under the feet", () => {
    setPlateSize({ size: { screen: 17 } });
    expect(drawn("Master Smith")).toEqual([["<Master Smith>", 100 - 49, 200, "14px 'Comic Relief'", "#ffcf70"]]);
    expect(drawn("Master Smith", 2)).toEqual([["<Master Smith>", 100 - 49 / 2, 189 + 11 / 2, "14px 'Comic Relief'", "#ffcf70"]]);
  });

  test("has the name of an NPC over its title, or either by itself", () => {
    const both = drawn("Under-Librarian", 1, "Sister Oriel");
    expect(both.map((one) => [one[0], one[3], one[4]])).toEqual([["Sister Oriel", "17px 'Comic Relief'", "gold"], ["<Under-Librarian>", "14px 'Comic Relief'", "#ffcf70"]]);
    expect(both[1][2] - both[0][2]).toBeGreaterThan(14);
    expect(drawn("", 1, "Sister Oriel")).toEqual([both[0]]);
  });

  test("draws nothing for one without a title", () => {
    for (const none of [" ", "", null]) expect(drawn(none)).toEqual([]);
  });
});

test("a title is shown in angle brackets, whatever is typed around it", () => {
  expect(titleLine("  Innkeeper ")).toBe("<Innkeeper>");
  expect(titleLine("<Innkeeper>")).toBe("<Innkeeper>");
  for (const none of [null, undefined, "", "  ", "<>"]) expect(titleLine(none)).toBe("");
});

test("the game keeps the title of an NPC that is made and of one that is changed", () => {
  const core = (file: string) => readFileSync(new URL(`../webserver/public/js/core/${file}`, import.meta.url), "utf8");
  expect(core("npc.ts")).toContain("subname: data.subname || \"\"");
  expect(core("socket.ts")).toContain("if (updatedNpc.subname !== undefined) liveNpc.subname = updatedNpc.subname || \"\";");
  expect(core("socket.ts")).toContain("subname: updatedNpc.subname || \"\"");
});

test("an NPC and the spirit healer have their name under the feet, not over the head", () => {
  for (const file of ["npc.ts", "spirithealer.ts"]) {
    const from = readFileSync(new URL(`../webserver/public/js/core/${file}`, import.meta.url), "utf8");
    expect(from).toContain("drawUnderFeet(");
    expect(from).not.toContain("drawOverheadPlate");
  }
});
