import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { drawNpcPlate, titleLine } from "../webserver/public/js/core/npcplate.ts";

// The name of an NPC and the title under it, as creatures have one.

function drawn(name: string | null, subname: string | null) {
  const out: Array<[string, number, number, string, string]> = [];
  const ctx: any = { save() {}, restore() {}, strokeText() {}, measureText: (text: string) => ({ width: text.length * 7 }), fillText(text: string, x: number, y: number) { out.push([text, x, y, this.font, this.fillStyle]); } };
  drawNpcPlate(ctx, { name, subname }, 100, 200);
  return out;
}

describe("drawNpcPlate", () => {
  test("draws the title under the name, where a guild stands under a player's", () => {
    expect(drawn("Thorn", "Master Smith")).toEqual([
      ["Thorn", 100, 200, "14px 'Comic Relief'", "gold"],
      ["<Master Smith>", 100, 216, "12px 'Comic Relief'", "#c9a655"],
    ]);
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
