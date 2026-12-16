import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BESIDE, KINDS, NEW_RECIPE_SECONDS, learnedByChoices, moveRank, professionPacket, reach, recipePacket, stationBesideAdmin, stationKindPacket, stationsPacket, stationsToDraw, withResult,
  validateProfession, validateRecipe, validateStationKind, withPictures, withProfession,
} from "../webserver/public/js/core/professioneditorrules.ts";
import { STAFF_TOOLS, staffToolGroups } from "../webserver/public/js/core/stafftools.ts";

// The profession editor: recipes, professions, kinds of station, and the stations placed on the map the admin stands
// on: what each save sends, and the server's checks run first.

const webserver = (file: string) => readFileSync(join(import.meta.dir, "../webserver", file), "utf8").replace(/\r\n/g, "\n");
const GAINS = { orange: { after: 0, chance: 100, points: 1 }, yellow: { after: 20, chance: 75, points: 1 }, green: { after: 30, chance: 25, points: 1 }, gray: { after: 40, chance: 0, points: 0 } };
const EASY = { ...GAINS, yellow: { after: 50, chance: 75, points: 1 }, green: { after: 60, chance: 25, points: 1 }, gray: { after: 70, chance: 0, points: 0 } };
const RANKS = [{ name: "Apprentice", raise: 75, skill: 0, level: 1, cost: 0 }, { name: "Journeyman", raise: 75, skill: 50, level: 10, cost: 500 }, { name: "Expert", raise: 150, skill: 125, level: 20, cost: 5000 }];
const smithing = { id: 1, name: "Smithing", icon: "anvil", description: "", kind: "primary", start_skill: 1, ranks: RANKS, gains: GAINS };
const fishing = { ...smithing, id: 2, name: "Fishing", gains: EASY };
const data: any = {
  professions: [smithing, fishing], stationKinds: [{ id: "forge", label: "Forge" }],
  limits: { materialsMax: 8, quantityMax: 999, coordinateMax: 1_000_000, toolsMax: 4, craftMsMax: 60000, ranksMax: 3, stationSizeMin: 16, stationSizeMax: 256, rule: { xp: 1_000_000 } },
};
const draft = (over: Record<string, any> = {}) => ({
  id: null, name: " Iron Bar ", station: "forge", materials: [{ item: "Iron Ore", quantity: "2" }, { item: "", quantity: 1 }], result_item: "Iron Bar", result_quantity: "1",
  profession_id: 1, required_skill: 25, learned_by: "trainer", train_cost: 40, own_colors: false, colors: GAINS, tools: ["Hammer", ""], craft_seconds: 1.5, xp: "20", xp_gray: true,
  result_sellable: false, result_binding: "equip", recipe_item: "", ...over,
});

test("the editor lists these parts in this order, and opens the rest from inside a profession", () => {
  expect(KINDS.filter((kind) => !kind.inside).map((kind) => kind.id)).toEqual(["professions", "activities", "stations", "placement"]);
  expect(KINDS.filter((kind) => kind.inside === "professions").map((kind) => kind.id)).toEqual(["recipes", "rules", "areas"]);
});

describe("saving a recipe", () => {
  test("sends all of it, with only what its way of being learned uses", () => {
    expect(recipePacket(draft())).toEqual({
      id: null, name: "Iron Bar", station: "forge", materials: [{ item: "Iron Ore", quantity: 2 }], result_item: "Iron Bar", result_quantity: 1,
      profession_id: 1, required_skill: 25, learned_by: "trainer", train_cost: 40, colors: null, activity_id: null, tools: ["Hammer"], craft_ms: 1500, xp: 20, xp_gray: true,
      result_sellable: false, result_binding: "equip", recipe_item: null,
    });
    expect(recipePacket(draft({ id: 7, learned_by: "item", recipe_item: "Old Scroll" }))).toMatchObject({ id: 7, train_cost: 0, recipe_item: "Old Scroll" });
    expect(recipePacket(draft({ own_colors: true, activity_id: 6 }))).toMatchObject({ colors: GAINS, activity_id: 6 });
    expect(recipePacket(draft({ profession_id: null, own_colors: true, learned_by: "known" }))).toMatchObject({ profession_id: null, required_skill: 0, colors: null });
  });

  test("the server's checks are run here first", () => {
    expect(validateRecipe(draft(), data)).toEqual({});
    expect(validateRecipe(draft({ name: " " }), data)).toEqual({ name: "A recipe needs a name." });
    expect(validateRecipe(draft({ materials: [] }), data)).toEqual({ materials: "A recipe needs 1 to 8 materials." });
    // the row it is in, though an empty one is above it
    expect(validateRecipe(draft({ materials: [{ item: "", quantity: 1 }, { item: "Coal", quantity: 0 }] }), data)).toEqual({ "materials.1.quantity": "Each material is 1 to 999." });
    expect(validateRecipe(draft({ result_item: "" }), data)).toEqual({ result_item: "Pick the item it makes." });
    expect(validateRecipe(draft({ result_quantity: 1000 }), data)).toEqual({ result_quantity: "A recipe makes 1 to 999." });
    expect(validateRecipe(draft({ station: "", profession_id: null, learned_by: "known" }), data)).toEqual({ station: "A recipe made anywhere needs a profession." });
    expect(validateRecipe(draft({ required_skill: 301 }), data)).toEqual({ required_skill: "Smithing only reaches 300 skill." });
    expect(validateRecipe(draft({ required_skill: 1.5 }), data)).toEqual({ required_skill: "The required skill is not a whole number." });
    expect(validateRecipe(draft({ craft_seconds: 61 }), data)).toEqual({ craft_seconds: "A craft takes 0 to 60 seconds." });
    expect(validateRecipe(draft({ xp: -1 }), data)).toEqual({ xp: "Experience is a whole number from 0 to 1000000." });
    expect(validateRecipe(draft({ own_colors: true, colors: { ...GAINS, green: { after: 5, chance: 25, points: 1 } } }), data)).toEqual({ "colors.green.after": "Colors must begin in order." });
  });

  test("how it can be learned depends on whether it has a profession", () => {
    expect(learnedByChoices(null).map((choice) => choice.value)).toEqual(["known", "item"]);
    expect(learnedByChoices(1).map((choice) => choice.value)).toEqual(["skill", "trainer", "item"]);
  });

  test("another profession brings its colors, unless the recipe has its own", () => {
    expect(withProfession(draft(), fishing as any, data)).toMatchObject({ profession_id: 2, colors: EASY, learned_by: "trainer" });
    expect(withProfession(draft({ own_colors: true }), fishing as any, data)).toMatchObject({ profession_id: 2, colors: GAINS });
    expect(withProfession(draft({ station: "" }), null, data)).toMatchObject({ profession_id: null, learned_by: "known", station: "forge" });
    expect(withProfession(draft({ learned_by: "known", profession_id: null }), smithing as any, data)).toMatchObject({ profession_id: 1, learned_by: "trainer" });
    expect(withProfession(draft({ learned_by: "item" }), null, data)).toMatchObject({ learned_by: "item" });
  });
});

describe("professions", () => {
  const profession = (over: Record<string, any> = {}) => ({ ...smithing, ...over });

  test("ranks are moved with every one kept, and reach what those before them add up to", () => {
    expect(moveRank(RANKS, 0, 2).map((rank) => rank.name)).toEqual(["Journeyman", "Expert", "Apprentice"]);
    expect(moveRank(RANKS, 2, 1).map((rank) => rank.name)).toEqual(["Apprentice", "Expert", "Journeyman"]);
    expect(moveRank(RANKS, 0, -1)).toEqual(RANKS);
    expect(reach(RANKS)).toEqual([75, 150, 300]);
  });

  test("a save sends it, the first rank with no skill to have first", () => {
    const sent = professionPacket(profession({ name: " Smithing ", trainers: ["Thorn"], players: 3, ranks: moveRank(RANKS, 0, 1) }));
    expect(sent).toMatchObject({ id: 1, name: "Smithing", icon: "anvil", kind: "primary", start_skill: 1, gains: GAINS });
    expect(sent.ranks.map((rank) => [rank.name, rank.skill])).toEqual([["Journeyman", 0], ["Apprentice", 0], ["Expert", 125]]);
    expect(Object.keys(sent)).not.toContain("players");
  });

  test("the server's checks are run here first", () => {
    const errors = (over: Record<string, any>) => validateProfession(profession(over), data);
    expect(errors({})).toEqual({});
    expect(errors({ name: "" })).toEqual({ name: "A profession needs a name." });
    expect(errors({ start_skill: 76 })).toEqual({ start_skill: "The skill it starts with is 0 to 75, what its first rank reaches." });
    expect(errors({ ranks: [] })).toEqual({ ranks: "A profession needs at least one rank." });
    expect(errors({ ranks: [RANKS[0], { ...RANKS[1], name: "", raise: 0, skill: 76, level: 0, cost: -1 }] })).toEqual({
      "ranks.1.name": "A rank needs a name.", "ranks.1.raise": "It must raise the skill by 1 or more.", "ranks.1.level": "Character levels start at 1.",
      "ranks.1.cost": "That is not an amount of coin.", "ranks.1.skill": "The ranks before it only reach 75.",
    });
    expect(errors({ gains: { ...GAINS, gray: { after: 40, chance: 101, points: 1.5 } } })).toEqual({ "gains.gray.chance": "A chance is 0 to 100.", "gains.gray.points": "Points are whole numbers from 0." });
  });
});

describe("stations to make", () => {
  test("a save sends the id, the name, the sprite and the size, checked first", () => {
    expect(stationKindPacket({ id: null, label: " Rune Altar ", sprite: "", size: "48", maps: [] })).toEqual({ id: null, label: "Rune Altar", sprite: null, size: 48 });
    expect(validateStationKind({ label: "Altar", size: 48 }, data)).toEqual({});
    expect(validateStationKind({ label: "", size: 8 }, data)).toEqual({ label: "A station needs a name.", size: "A station is 16 to 256 px." });
  });
});

describe("stations", () => {
  test("one is placed beside the admin, at their feet", () => {
    expect(stationBesideAdmin({ x: 100.4, y: 200 }, 24, "anvil")).toEqual({ x: 100 + BESIDE, y: 224, station: "anvil" });
  });

  test("saving sends the map and each station", () => {
    expect(stationsPacket("town", [{ x: 1, y: 2, station: "forge", extra: true } as any])).toEqual({ map: "town", stations: [{ x: 1, y: 2, station: "forge" }] });
  });
});

describe("the tool", () => {
  test("is on the staff bar only for those allowed it, and the gathering areas have no tool of their own", () => {
    expect(STAFF_TOOLS.find((tool) => tool.id === "profession_editor")).toMatchObject({ name: "Profession Editor", command: "/professions" });
    expect(STAFF_TOOLS.some((tool) => /gathering/i.test(tool.id + tool.name))).toBe(false);
    expect(staffToolGroups([]).flat().some((tool) => tool.id === "profession_editor")).toBe(false);
    expect(staffToolGroups(["profession_editor"]).flat().map((tool) => tool.id)).toEqual(["profession_editor"]);
  });

  test("has its page, and the game hands the editor's packets to it", () => {
    expect(webserver("server.ts")).toContain('"/profession-editor": professioneditor_html,');
    expect(webserver("public/professioneditor.html")).toContain('src="./js/core/professioneditorbridge.js"');
    const socket = webserver("public/js/core/socket.ts");
    for (const packet of ["TOGGLE_PROFESSION_EDITOR", "PROFESSION_EDITOR_DATA", "PROFESSION_EDITOR_RESULT", "PROFESSION_EDITOR_UPDATED", "PROFESSION_EDITOR_PREVIEW_SPOTS"]) expect(socket).toContain(`case "${packet}":`);
    expect(socket).not.toContain("GATHERING_EDITOR_");
    expect(socket).not.toContain("gatheringeditor.js");
    expect(webserver("server.ts")).not.toContain("/gathering-editor");
  });

  test("is documented, with its permission", () => {
    expect(webserver("documentation/tools/profession-editor.md")).toContain("tools.profession_editor");
    expect(webserver("documentation/engine/permissions.md")).toContain("tools.profession_editor");
  });
});

describe("the pictures to pick from", () => {
  const sent = { sprites: [{ name: "kiln", image: "/sprite?name=kiln" }], icons: [{ name: "anvil", image: "/icon?name=anvil" }, { name: "bare", image: null }], professions: [{ ...smithing, description: "/craft it" }] };

  test("are read from the asset server, and nothing else the editor is sent is changed", () => {
    expect(withPictures(sent, "https://assets")).toEqual({
      sprites: [{ name: "kiln", image: "https://assets/sprite?name=kiln" }],
      icons: [{ name: "anvil", image: "https://assets/icon?name=anvil" }, { name: "bare", image: null }],
      professions: sent.professions,
    });
  });

  test("so are the items' icons and the sheets of the character", () => {
    const body = { templateUrl: "/template?name=body", imageUrl: "/sheet?name=body" };
    expect(withPictures({ itemIcons: { Coal: "/icon?name=coal" }, character: { body, head: null } }, "https://assets")).toEqual({
      itemIcons: { Coal: "https://assets/icon?name=coal" }, character: { body: { templateUrl: "https://assets/template?name=body", imageUrl: "https://assets/sheet?name=body" }, head: null },
    });
  });

  test("a full address is kept, as for data that already went through", () => {
    const once = withPictures(sent, "https://assets");
    expect(withPictures(once, "https://assets")).toEqual(once);
  });

  test("the game gives both the list and every answer to a save to the editor that way", () => {
    const game = webserver("public/js/core/professioneditor.ts");
    expect(game.match(/withPictures\(/g)?.length).toBe(2);
  });
});

describe("what a new record is filled in with, and says", () => {
  test("a new recipe takes 2 seconds to craft", () => {
    expect(NEW_RECIPE_SECONDS).toBe(2);
    expect(webserver("public/js/core/professiontabrecipes.ts")).toContain("craft_seconds: NEW_RECIPE_SECONDS,");
  });
});

describe("the stations drawn while the editor is open", () => {
  const held = { map: "town.json", stations: [{ x: 10, y: 20, station: "forge" }], kinds: [], range: 120 };
  const moved = [{ x: 90, y: 20, station: "forge" }];

  test("are the editor's on the map it has open, with the reach the server sent", () => {
    expect(stationsToDraw(held, { map: "town", stations: moved }, "town")).toEqual({ ...held, map: "town", stations: moved });
  });

  test("are the server's again once it is closed, or on another map than it has open", () => {
    expect(stationsToDraw(held, null, "town")).toEqual({ ...held, map: "town" });
    expect(stationsToDraw(held, { map: "cave", stations: moved }, "town")).toEqual({ ...held, map: "town" });
  });

  test("are left as they are when the server has sent none for the map", () => {
    expect(stationsToDraw(null, { map: "town", stations: moved }, "town")).toBeNull();
    expect(stationsToDraw(held, null, "cave")).toBeNull();
  });

  test("opening the editor starts from what the server sent before its code was loaded", () => {
    expect(webserver("public/js/core/professioneditor.ts")).toContain("this.held ??= sentStations();");
  });
});

describe("picking the item a recipe makes", () => {
  const options = [{ name: "Oath Blade", sellable: false, binding: "soulbound" }];
  const draft = { name: "Blade", result_item: "Oath Blade", result_sellable: true, result_binding: "none" };

  test("shows that item's own options, so saving does not change it", () => {
    expect(withResult(draft, options)).toEqual({ ...draft, result_sellable: false, result_binding: "soulbound" });
  });

  test("an item not among them sells and does not bind", () => {
    expect(withResult({ ...draft, result_item: "Iron Bar", result_sellable: false, result_binding: "equip" }, options)).toMatchObject({ result_sellable: true, result_binding: "none" });
  });

  test("the recipe page does so when an item is picked", () => {
    expect(webserver("public/js/core/professiontabrecipes.ts")).toContain("() => Object.assign(draft, withResult(draft, data.itemOptions))");
  });
});

test("an open editor asks again when tiles are marked in the map editor or zones are saved", () => {
  const socket = webserver("public/js/core/socket.ts");
  const handled = (type: string) => socket.slice(socket.indexOf(`case "${type}"`)).split("break;").slice(0, type === "MAP_ZONES" ? 2 : 1).join("");
  for (const type of ["TILE_ACTIVITY_DATA", "MAP_ZONES"]) expect(handled(type)).toContain("professionEditorAsk?.()");
  expect(webserver("public/js/core/professioneditor.ts")).toContain("professionEditorAsk = () => this.isActive && this.ask()");
});
