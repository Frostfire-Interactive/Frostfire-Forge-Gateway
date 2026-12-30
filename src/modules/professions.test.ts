// What players see of professions: their window, the trainer's, and what a recipe item asks for.
import { describe, expect, test } from "bun:test";
import { talkOpensWindow } from "../webserver/public/js/core/npctalk.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dropQuestion, madeWhere, nextRankNeeds, offerRow, professionGroups, recipesOf, requirementLine, skillShare, startButton, waitWords } from "../webserver/public/js/core/professionrules.ts";
import { ACTIONS, DEFAULT_BINDINGS, parseBindings } from "../webserver/public/js/core/keybinds.ts";

const core = (file: string) => readFileSync(join(import.meta.dir, "../webserver/public/js/core", file), "utf8").replace(/\r\n/g, "\n");
const smith = (over: Record<string, any> = {}) => ({
  id: 1, name: "Blacksmithing", iconUrl: null, description: "", kind: "primary" as const, rank: "Apprentice", skill: 40, cap: 75,
  nextRank: { name: "Journeyman", skill: 50, level: 10 }, ...over,
});
const view = (over: Record<string, any> = {}) => ({ professions: [smith()], recipes: [], teaches: [{ recipe: 8, profession: "Blacksmithing", skill: 50 }], primaryMax: 2, countMax: 100, ...over });

describe("a recipe item", () => {
  test("says the profession and skill it needs, met only with the skill", () => {
    const item = { type: "consumable", teaches_recipe: 8 };
    expect(requirementLine(item, view())).toEqual({ text: "Requires Blacksmithing (50)", met: false });
    expect(requirementLine(item, view({ professions: [smith({ skill: 50 })] }))).toEqual({ text: "Requires Blacksmithing (50)", met: true });
    expect(requirementLine(item, view({ professions: [] }))).toEqual({ text: "Requires Blacksmithing (50)", met: false });
  });

  test("says nothing when it teaches a recipe of no profession, or no recipe", () => {
    expect(requirementLine({ type: "consumable", teaches_recipe: 9 }, view())).toBeNull();
    expect(requirementLine({ type: "material" }, view())).toBeNull();
    expect(requirementLine({ type: "consumable", teaches_recipe: 8 }, null)).toBeNull();
  });
});

describe("the professions window", () => {
  test("the skill bar, also for a skill over the limit", () => {
    expect(skillShare(smith())).toBeCloseTo(53.33, 1);
    expect(skillShare(smith({ skill: 100 }))).toBe(100);
    expect(skillShare(smith({ cap: 0, skill: 0 }))).toBe(0);
  });

  test("what the next rank needs: its level and its skill, met or not", () => {
    const needs = (level: boolean, skill: boolean) => [{ text: "Level 10", met: level }, { text: "Blacksmithing (50)", met: skill }];
    expect(nextRankNeeds(smith(), 12)).toEqual({ name: "Journeyman", needs: needs(true, false), ready: false });
    expect(nextRankNeeds(smith({ skill: 60 }), 5)).toEqual({ name: "Journeyman", needs: needs(false, true), ready: false });
    expect(nextRankNeeds(smith(), 5)).toEqual({ name: "Journeyman", needs: needs(false, false), ready: false });
    expect(nextRankNeeds(smith({ skill: 60 }), 12)).toEqual({ name: "Journeyman", needs: needs(true, true), ready: true });
    expect(nextRankNeeds(smith({ nextRank: { name: "Adept", skill: 0, level: 1 } }), 1)).toEqual({ name: "Adept", needs: [], ready: true });
    expect(nextRankNeeds(smith({ nextRank: null }), 60)).toBeNull();
  });

  test("the primary professions with the room left for more, and the secondary ones", () => {
    const fishing = smith({ id: 2, name: "Fishing", kind: "secondary" });
    expect(professionGroups(view({ professions: [fishing, smith()] })).map((group) => [group.title, group.count, group.held.map((p) => p.name), group.free])).toEqual([
      ["Primary", "1 / 2", ["Blacksmithing"], 1], ["Secondary", "", ["Fishing"], 0],
    ]);
    // the limit may have been lowered since they were learned
    expect(professionGroups(view({ primaryMax: 0 })).map((group) => [group.title, group.free])).toEqual([["Primary", 0], ["Secondary", 0]]);
    expect(professionGroups(view({ professions: [fishing], primaryMax: 0 })).map((group) => group.title)).toEqual(["Secondary"]);
    // Secondary is always listed, with none in it yet
    expect(professionGroups(view({ professions: [] })).map((group) => [group.title, group.held.length])).toEqual([["Primary", 0], ["Secondary", 0]]);
  });

  test("the recipes of one profession, and those of none", () => {
    const recipes: any[] = [{ name: "Nails", profession: "Blacksmithing", required_skill: 1 }, { name: "Bandage", profession: null, required_skill: 0 }];
    expect(recipesOf(recipes, "Blacksmithing").map((r) => r.name)).toEqual(["Nails"]);
    expect(recipesOf(recipes, null).map((r) => r.name)).toEqual(["Bandage"]);
  });

  test("one made anywhere is made here, one made at a station names it", () => {
    const label = (id: string) => ({ forge: "Forge", anvil: "Anvil" })[id] ?? null;
    expect(madeWhere("", label)).toBeNull();
    expect(madeWhere("forge", label)).toBe("Made at a Forge");
    expect(madeWhere("anvil", label)).toBe("Made at an Anvil");
    expect(madeWhere("old_loom", label)).toBe("Made at a station");
  });

  test("a button for what is done anywhere, with the wait left on it", () => {
    const start = { id: 4, name: "Meditation", wait: 45_000 };
    expect(startButton({ ...start, wait: 0 }, 0)).toEqual({ text: "Meditation", can: true });
    expect(startButton(start, 0)).toEqual({ text: "Meditation in 45 s", can: false });
    expect(startButton(start, 44_100)).toEqual({ text: "Meditation in 1 s", can: false });
    expect(startButton(start, 45_000)).toEqual({ text: "Meditation", can: true });
    expect([900, 60_000, 61_000, 3_600_000, 3_660_000, 90_000_000, 86_400_000].map(waitWords)).toEqual(["1 s", "1 min", "1 min 1 s", "1 h", "1 h 1 min", "1 d 1 h", "1 d"]);
  });

  test("a drop asks first", () => {
    expect(dropQuestion(smith())).toBe("Give up Blacksmithing? You lose your skill of 40, its ranks and the recipes you learned for it. This cannot be undone.");
    const source = core("professions.ts");
    expect(source.match(/PROFESSION_DROP/g)?.length).toBe(1);
    expect(source).toContain("dropQuestion(");
  });
});

describe("the trainer window", () => {
  const offer = (over: Record<string, any> = {}): any => ({ kind: "recipe", id: 3, name: "Nails", iconUrl: null, cost: 40, state: "available", reason: null, needs: [], ...over });

  test("an offer can be learned, says why it cannot, or is known", () => {
    expect(offerRow(offer(), 40)).toEqual({ can: true, note: null });
    // what it asks for is listed beside it, so the reason is said only when it is something else
    const needs = [{ text: "Level 10", met: true }, { text: "Blacksmithing (50)", met: false }];
    expect(offerRow(offer({ state: "locked", reason: "You need 50 Blacksmithing for that.", needs }), 99)).toEqual({ can: false, note: null });
    expect(offerRow(offer({ state: "locked", reason: "You can only have 2 primary professions.", needs: [{ text: "Level 5", met: true }] }), 99).note).toBe("You can only have 2 primary professions.");
    expect(offerRow(offer(), 39)).toEqual({ can: false, note: "You cannot afford that." });
    expect(offerRow(offer({ state: "locked", reason: "You need 60 Blacksmithing for that." }), 99)).toEqual({ can: false, note: "You need 60 Blacksmithing for that." });
    expect(offerRow(offer({ state: "known" }), 99)).toEqual({ can: false, note: "Known" });
  });

  test("the skill the player has in it is a bar, as in the professions window", () => {
    for (const file of ["trainer.ts", "professions.ts"]) expect(core(file)).toContain("skillBar(");
  });

  test("talking to a trainer offers it, also with nothing else to say", () => {
    const frame = core("questframe.ts");
    expect(frame).toContain(">Train me</div>");
    expect(frame).toContain('sendRequest({ type: "TRAINER_OPEN", data: { npcId } });');
    expect(frame).toContain("if (!talkOpensWindow(data)) {");
    expect(talkOpensWindow({ quests: [], trainer: true })).toBe(true);
    expect(core("npc.ts")).toContain("!npc.auctioneer && !npc.trainer");
  });
});

describe("the key", () => {
  test("J opens the professions window, also from the menu of a phone", () => {
    expect(ACTIONS.find((action) => action.id === "professions")).toMatchObject({ label: "Professions", group: "Windows", defaultCode: "KeyJ" });
    expect(core("../../game.html")).toContain('data-action="professions" data-hotkey="KeyJ"');
    expect(core("input.ts")).toContain("KeyJ: () => {");
  });

  test("a player who had J on something else keeps their keys, and the window gets a free one", () => {
    const held = parseBindings(JSON.stringify({ mount: "KeyJ" }));
    expect(held.mount).toBe("KeyJ");
    expect(held.professions).not.toBe("KeyJ");
    expect(new Set(Object.values(held)).size).toBe(ACTIONS.length);
    expect(held.inventory).toBe(DEFAULT_BINDINGS.inventory);
  });
});
