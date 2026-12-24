import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { setNameSize } from "../webserver/public/js/core/namesize.ts";
import { drawNpcPlate, titleLine } from "../webserver/public/js/core/npcplate.ts";

// The name of an NPC and the title under it, as creatures have one.

function drawn(name: string | null, subname: string | null, zoom = 1) {
  const out: Array<[string, number, number, string, string]> = [];
  let left = 0, top = 0, scale = 1;
  const ctx: any = { save() {}, restore() {}, translate(x: number, y: number) { left = x; top = y; }, scale(k: number) { scale = k; }, strokeText() {}, measureText: (text: string) => ({ width: text.length * 7 }), fillText(text: string, x: number, y: number) { out.push([text, left + x * scale, top + y * scale, this.font, this.fillStyle]); } };
  drawNpcPlate(ctx, { name, subname }, 100, 189, zoom);
  return out;
}

setNameSize({ screen: 14 });

describe("drawNpcPlate", () => {
  test("draws the title under the name, where a guild stands under a player's", () => {
    expect(drawn("Thorn", "Master Smith")).toEqual([
      ["Thorn", 100, 200, "14px 'Comic Relief'", "gold"],
      ["<Master Smith>", 100, 216, "12px 'Comic Relief'", "#c9a655"],
    ]);
  });

  test("is as big on the screen at every zoom, from the same place under the feet", () => {
    expect(drawn("Thorn", "Master Smith", 2)).toEqual([
      ["Thorn", 100, 189 + 11 / 2, "14px 'Comic Relief'", "gold"],
      ["<Master Smith>", 100, 189 + 27 / 2, "12px 'Comic Relief'", "#c9a655"],
    ]);
  });

  test("takes the size the server sends, and keeps it when none comes", () => {
    setNameSize({ screen: 28, touch: 10 });
    for (const nothing of [undefined, null, {}, { screen: "x" }, { screen: 0 }]) setNameSize(nothing);
    expect(drawn("Thorn", "Smith").map(([, , y, font]) => [y, font])).toEqual([[211, "28px 'Comic Relief'"], [243, "24px 'Comic Relief'"]]);
    setNameSize({ screen: 14 });
  });

  test("draws only what there is, and a title with no name in the name's place", () => {
    expect(drawn("Thorn", null).map(([text]) => text)).toEqual(["Thorn"]);
    expect(drawn(" ", " ")).toEqual([]);
    expect(drawn(null, "Beggar").map(([text, , y]) => [text, y])).toEqual([["<Beggar>", 200]]);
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
