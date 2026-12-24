import { describe, expect, test } from "bun:test";
import {
  activityDraft, activityErrors, activityPacket, activitySummary, areaErrors, areaNote, areaPacket, areaSummary, blankArea, blankRule, ruleActivities, ruleChoices, ruleDraft, ruleErrors, rulePacket,
  creatureTypes, creatureWords, levelExample, recipeActivities, recipeActivity, ruleSummary, ruleWarning, textsOf, timingStep, whereHeld, withRuleProfession, withWhere,
} from "../webserver/public/js/core/activityrules.ts";
import { homeOf, listsUnder, sectionsOf, worldLists } from "../webserver/public/js/core/professionsections.ts";

// Activities, rule sets and gathering areas in the profession editor, and the tabs inside a profession that list them.

const GAINS = { orange: { after: 0, chance: 100, points: 1 }, yellow: { after: 20, chance: 75, points: 1 }, green: { after: 30, chance: 25, points: 1 }, gray: { after: 40, chance: 0, points: 0 } };
const EASY = { ...GAINS, orange: { after: 0, chance: 50, points: 2 } };
const RANKS = [{ name: "Apprentice", raise: 75, skill: 0, level: 1, cost: 0 }];
const step = { kind: "cast", text: "Mining", ms: 3000, still: true, animation: "mine", face: true };
const line = { kind: "line", animation: "cast_*", face: true, bite_from: 3000, bite_to: 10_000, react: 5000, reel_from: 1000, reel_to: 60_000, walk: 64 };
const ownTime = { kind: "cast", text: "{recipe}", ms: 1000, recipe_time: true, still: true, animation: "cast_*", face: false };
const activity = (id: number, name: string, over: Record<string, any> = {}) => ({
  id, name, builtin: null, where: "world", verb: "mine", reach: 100, tool: "none", uses: [], level: 0, peace: true, steps: [step], success: { message: "", tool_chance: 0, wait: 0 }, failure: { message: "", tool_chance: 0, wait: 0 },
  texts: { gone: "There is nothing there to {verb}." }, body: { looted: true, who: "anyone", stays: 60_000, goes: true }, spots: { rests: 0, around: 0 }, usual: null, used_by: [], ...over,
});
const profession = (id: number, name: string, activities: number[], gains: any = GAINS) => ({ id, name, icon: null, description: "", kind: "primary", start_skill: 1, ranks: RANKS, gains, activities, trainers: [], players: 0 });
const rule = (id: number, name: string, over: Record<string, any> = {}) => ({
  id, name, activity_id: 4, profession_id: 1, required_skill: 0, tools: ["Pickaxe"], gives: [{ item: "Copper Ore", chance: 100, min: 1, max: 3, skill: 0 }], pick: "one", fail_chance: 0, fail_until: 0, colors: null,
  xp: 0, xp_gray: true, areas: 0, tiles: 0, zones: [], usual: [], creatures: { types: [], named: [] }, skill_per_level: 0, ...over,
});
const area = (id: number, over: Record<string, any> = {}) => ({
  id, map: "caves", x: 5, y: 6, radius: 128, size: 32, item: "Copper Ore", rule_id: 1, max_nodes: 5, respawn_min_s: 60, respawn_max_s: 90, enabled: true, stays: false, ...over,
});
const recipe = (id: number, name: string, over: Record<string, any> = {}) => ({ id, name, result_item: name, profession_id: 1, required_skill: 5, learned_by: "trainer", activity_id: null, ...over });
const data: any = {
  here: "overworld",
  professions: [profession(1, "Mining", [4, 3]), profession(2, "Herbalism", [1], EASY), profession(5, "Idle", [])],
  activities: [
    activity(1, "Gathering", { builtin: "gathering", verb: "gather", used_by: ["Herbalism"] }), activity(2, "Fishing", { builtin: "fishing", where: "tiles", verb: "fish", reach: 256, tool: "hand", steps: [line] }),
    activity(3, "Crafting", { builtin: "crafting", where: "station", steps: [ownTime], used_by: ["Mining"] }), activity(4, "Mine ore", { tool: "hand", used_by: ["Mining"] }), activity(5, "Dig", {}),
  ],
  rules: [rule(1, "Iron", { required_skill: 50, areas: 1 }), rule(2, "Copper"), rule(3, "Leaf", { activity_id: 1, profession_id: 2, gives: [] })],
  areas: [area(1), area(2, { rule_id: 2, map: "overworld", item: "Pebbles", enabled: false }), area(3, { rule_id: null })],
  recipes: [recipe(1, "Pick"), recipe(2, "Torch", { profession_id: null, required_skill: 0, learned_by: "known" })],
  creatures: [{ id: 31, name: "Wolf", type: "beast", from: 3, to: 5 }, { id: 32, name: "Old Grizzly", type: "beast", from: 60, to: 60 }, { id: 33, name: "Ghoul", type: "Undead", from: 8, to: 9 }],
  items: ["Copper Ore", "Iron Ore", "Pickaxe", "Iron Pick", "Pebbles"], animations: [{ value: "cast_*", label: "Cast" }, { value: "mine", label: "Mine" }], defaults: { ranks: RANKS, gains: GAINS, areaSize: 32 },
  limits: {
    activity: { name: 64, verb: 32, text: 200, steps: 2, ms: 600_000, reach: 4096, walk: 4096, uses: 8, quantity: 999, level: 10_000, wait: 604_800_000, stays: 3_600_000, rests: 86_400_000, around: 4096, hits: 20, misses: 20 },
    rule: { name: 64, gives: 12, tools: 12, quantity: 999, xp: 1_000_000, chanceMin: 0.01, types: 16, type: 64, creatures: 64, perLevel: 1000 },
    area: { radiusMin: 32, radiusMax: 4096, nodesMax: 200, respawnMax: 86400, coordinateMax: 1_000_000, sizeMin: 8, sizeMax: 128 },
  },
};
const mine = () => activityDraft(data.activities[3]);

describe("the tabs inside a profession", () => {
  const tabs = (of: any) => sectionsOf(data, of).map((one) => [one.label, ...one.lists.map((list) => `${list.kind}: ${list.rows.map((row) => row.name).join(", ")}`)]);

  test("one for each activity, with only what is of that profession, by the skill it needs", () => {
    expect(tabs(data.professions[0])).toEqual([["General"], ["Ranks and skill"], ["Mine ore", "rules: Copper, Iron", "areas: Copper Ore, Pebbles"], ["Crafting", "recipes: Pick"]]);
    expect(tabs(data.professions[1])).toEqual([["General"], ["Ranks and skill"], ["Gathering", "rules: Leaf", "areas: "]]);
  });

  test("a profession with nothing has its own two", () => {
    expect(tabs(data.professions[2])).toEqual([["General"], ["Ranks and skill"]]);
  });

  test("No profession lists what asks for none: recipes, activities nobody has, and areas without a rule set", () => {
    expect(tabs(null)).toEqual([["Fishing", "rules: "], ["Crafting", "recipes: Torch"], ["Dig", "rules: ", "areas: "], ["Areas without rules", "areas: Copper Ore"]]);
  });

  test("a recipe of a profession that was never given Crafting is still listed", () => {
    const lone = { ...data, recipes: [recipe(9, "Nail", { profession_id: 5 })] };
    expect(sectionsOf(lone, lone.professions[2]).at(-1)).toMatchObject({ id: "recipes", label: "Recipes", lists: [{ rows: [{ name: "Nail" }] }] });
  });

  test("one on tiles lists where each of its rule sets is, and has no areas", () => {
    const pond = rule(7, "Pond", { activity_id: 2, profession_id: null, tiles: 12, zones: ["Harbor on overworld"] }), [fishing] = sectionsOf({ ...data, rules: [pond, rule(8, "Reef", { activity_id: 2, profession_id: null })] }, null);
    expect(fishing!.lists.map((list) => list.kind)).toEqual(["rules"]);
    expect(fishing!.lists[0]!.rows.map((row) => row.note)).toEqual(["Copper Ore · 12 tiles, Harbor on overworld", "Copper Ore · not placed yet"]);
  });

  test("one at stations lists the recipes made by it; those that name none are the original's", () => {
    const smelt = activity(6, "Smelting", { where: "station", steps: [ownTime], used_by: ["Mining"] });
    const two = { ...data, activities: [...data.activities, smelt], professions: [profession(1, "Mining", [3, 6])], recipes: [recipe(1, "Pick"), recipe(3, "Bar", { activity_id: 6 }), recipe(4, "Axe", { activity_id: 3 })] };
    expect(sectionsOf(two, two.professions[0]).slice(2).map((one) => [one.label, one.lists[0]!.rows.map((row) => row.name), one.lists[0]!.preset])).toEqual([
      ["Crafting", ["Axe", "Pick"], { profession_id: 1, activity_id: 3 }], ["Smelting", ["Bar"], { profession_id: 1, activity_id: 6 }],
    ]);
    expect(homeOf(two, "recipes", two.recipes[1])).toEqual({ id: 1, section: "activity-6" });
    // what names one the profession does not have is listed all the same
    const lost = { ...two, professions: [profession(1, "Mining", [6])] };
    expect(sectionsOf(lost, lost.professions[0]).at(-1)).toMatchObject({ id: "recipes", lists: [{ rows: [{ name: "Axe" }, { name: "Pick" }] }] });
    expect(recipeActivities(two, 1).map((one) => one.name)).toEqual(["Crafting", "Smelting"]);
    expect(recipeActivities(two, null).map((one) => one.name)).toEqual(["Crafting", "Smelting"]);
    expect([recipeActivity(two, 1, null), recipeActivity(two, 1, 6), recipeActivity(lost, 1, 3), recipeActivity(data, 5, 3)]).toEqual([3, 6, 6, null]);
  });

  test("what is added there starts with the activity, the profession and the first rule set", () => {
    const [rules, areas] = sectionsOf(data, data.professions[0])[2]!.lists;
    expect(rules!.preset).toEqual({ activity_id: 4, profession_id: 1 });
    expect(areas!.preset).toEqual({ rule_id: 2 });
    expect(areas!.wait).toBeUndefined();
    expect(sectionsOf(data, null)[2]!.lists[1]!.wait).toBe("Make a rule set first: areas and objects go by one.");
    expect(worldLists(data, data.activities[3])[0]!.rows).toHaveLength(2);
  });

  test("what is listed under an open one goes by where it is done as picked now, before it is saved", () => {
    const saved = data.activities[3], titles = (draft: any) => listsUnder(data, draft).map((list) => list.title);
    expect(titles(saved)).toEqual(["Rule sets", "Areas and objects"]);
    expect(titles({ ...saved, where: "tiles" })).toEqual(["Rule sets"]);
    expect(listsUnder(data, { ...saved, where: "tiles" })[0]!.empty).toContain("mark tiles with it");
    expect([titles({ ...saved, where: "station" }), titles({ ...saved, where: "creatures" }), titles({ ...saved, where: "anywhere" })]).toEqual([[], ["Rule sets"], ["Rule sets"]]);
    expect(titles({ ...saved, id: 999 })).toEqual([]);
  });

  test("a record inside one says where it is listed", () => {
    expect(homeOf(data, "rules", data.rules[0])).toEqual({ id: 1, section: "activity-4" });
    expect(homeOf(data, "areas", data.areas[0])).toEqual({ id: 1, section: "activity-4" });
    expect(homeOf(data, "recipes", data.recipes[0])).toEqual({ id: 1, section: "activity-3" });
    expect(homeOf(data, "recipes", data.recipes[1])).toEqual({ id: "none", section: "activity-3" });
    expect(homeOf(data, "areas", data.areas[2])).toMatchObject({ id: "none" });
  });
});

describe("an activity", () => {
  test("is edited in seconds and sent in milliseconds", () => {
    const draft = mine();
    expect(draft.steps[0]).toMatchObject({ seconds: 3, animation: "mine" });
    draft.steps[0].seconds = "1.25";
    draft.steps[0].animation = "";
    expect(activityPacket(draft)).toMatchObject({ id: 4, name: "Mine ore", where: "world", tool: "hand", steps: [{ kind: "cast", text: "Mining", ms: 1250, still: true, animation: null, face: true }] });
    expect(activityPacket({ ...draft, tool: "none", success: { message: " Done. ", tool_chance: 5, wait: 0.5 } }).success).toEqual({ message: "Done.", tool_chance: 0, wait: 500 });
  });

  test("the server's checks are run here first, under the same fields", () => {
    expect(activityErrors(mine(), data)).toEqual({});
    const wrong = {
      ...mine(), name: "crafting", verb: "", reach: 0, level: -1, uses: [{ item: "Gold", quantity: 0 }, { item: "Pebbles", quantity: 1 }, { item: "pebbles", quantity: 1 }],
      steps: [{ text: "", seconds: 0, animation: "dance", still: true }], failure: { message: "", tool_chance: 101, wait: 0 }, texts: { gone: "x".repeat(201) },
    };
    expect(activityErrors(wrong, data)).toEqual({
      name: "That name is taken.", verb: "The verb is missing.", reach: "Reach must be a whole number from 1 to 4096.", level: "The level must be a whole number from 0 to 10000.",
      "uses.0.item": "There is no item called Gold.", "uses.0.quantity": "The amount must be a whole number from 1 to 999.", "uses.2.item": "pebbles is in the list twice.",
      "steps.0.text": "The cast bar's text is missing.", "steps.0.ms": "The time must be above 0 and at most 600 seconds.", "steps.0.animation": "The character has no such animation.",
      "failure.tool_chance": "The chance must be 0 to 100 %.", "texts.gone": "The text is 200 characters at most.",
    });
    expect(activityErrors({ ...mine(), steps: [] }, data)).toEqual({ steps: "Add 1 to 2 steps." });
    expect(activityErrors(mine(), { ...data, animations: [] })).toEqual({});
  });

  test("says what a player goes through", () => {
    expect(activitySummary(mine(), data)[0]).toBe("The player needs a tool in hand and stands still for 3 seconds, playing Mine.");
    const draft = { ...mine(), tool: "none", peace: false, level: 5, uses: [{ item: "Pebbles", quantity: 2 }], steps: [{ seconds: 1, still: false, animation: "" }], used_by: ["Mining", "Digging"] };
    expect(activitySummary(draft, data)).toEqual([
      "The player works for 1 second, with no animation, and may walk.", "They may be up to 100 px away.", "They must be level 5.", "It can be done in combat.",
      "Every try uses up 2 Pebbles, whatever comes of it.", "Mining and Digging share it: a change is for all of them.",
    ]);
    const bare = { ...data, rules: [...data.rules, rule(9, "Tin", { tools: [] })] };
    expect(activitySummary(mine(), bare).at(-1)).toBe("Nobody can do it by Tin until a tool is picked there.");
    expect(activitySummary({ ...mine(), tool: "none" }, bare).join()).not.toContain("Tin");
  });
});

describe("an activity on tiles or at stations", () => {
  const fishing = () => activityDraft(data.activities[1]), crafting = () => activityDraft(data.activities[2]);

  test("a line is edited in seconds and sent in milliseconds; a bar of the recipe's time is sent as one", () => {
    expect(fishing().steps[0]).toMatchObject({ kind: "line", bite_from: 3, bite_to: 10, react: 5, reel_from: 1, reel_to: 60, walk: 64 });
    expect(activityPacket(fishing())).toMatchObject({ where: "tiles", steps: [line] });
    expect(activityPacket(crafting()).steps).toEqual([ownTime]);
    expect(activityPacket(mine()).steps[0]).not.toHaveProperty("recipe_time");
    // a recipe names its tools, and they are kept
    expect(activityPacket({ ...crafting(), tool: "hand", success: { message: "", tool_chance: 5, wait: 0 } })).toMatchObject({ tool: "none", success: { tool_chance: 0 } });
  });

  test("the server's checks are run here first, under the same fields", () => {
    const steps = (draft: any, ...over: object[]) => activityErrors({ ...draft, steps: over.map((one) => ({ ...draft.steps[0], ...one })) }, data);
    expect([activityErrors(fishing(), data), activityErrors(crafting(), data)]).toEqual([{}, {}]);
    expect(steps(fishing(), { bite_to: 2, reel_from: 5, reel_to: 4, react: 0, walk: -1 })).toEqual({
      "steps.0.bite_to": "The longest can't be less than the shortest.", "steps.0.reel_to": "The longest can't be less than the shortest.", "steps.0.react": "The time must be 0.001 to 600 seconds.",
      "steps.0.walk": "The distance must be a whole number from 0 to 4096.",
    });
    expect(steps(fishing(), {}, {})).toEqual({ "steps.1.kind": "An activity has one line at most." });
    expect(activityErrors({ ...mine(), steps: fishing().steps }, data)).toEqual({ "steps.0.kind": "A line needs tiles to be cast on." });
    expect(activityErrors({ ...mine(), steps: crafting().steps }, data)).toEqual({ "steps.0.recipe_time": "Only at a station is there a recipe to take the time of." });
    // the time of the recipe's bar is the recipe's, whatever is left in the field
    expect(steps(crafting(), { seconds: "" })).toEqual({});
  });

  test("moved somewhere else, it keeps what can be done there, and says what it lost", () => {
    const ore = mine();
    expect(withWhere(ore, "tiles")).toMatchObject({ where: "tiles", steps: ore.steps, moved: null });
    const both = { ...fishing(), steps: [...ore.steps, ...fishing().steps] };
    expect(withWhere(both, "world")).toMatchObject({ steps: ore.steps, moved: "The line was taken out: it needs tiles to be cast on." });
    expect(withWhere(fishing(), "world").steps).toEqual([expect.objectContaining({ kind: "cast", text: "Working", seconds: 1 })]);
    expect(withWhere(crafting(), "tiles")).toMatchObject({ steps: [{ text: "Working" }], moved: "The bar of the recipe's time was taken out: only a station has recipes." });
    expect(withWhere({ ...ore, reach: "" }, "station").reach).toBe(100);
  });

  test("where it is done stays while something is under it", () => {
    expect(whereHeld(activityDraft(data.activities[4]), data)).toBeNull();
    expect(whereHeld(mine(), data)).toBe("Locked while something is under it: 2 rule sets.");
    const used = { ...data, recipes: [recipe(1, "Pick", { activity_id: 3 })], rules: [rule(1, "Pond", { activity_id: 2, tiles: 1 })] };
    expect([whereHeld(crafting(), used), whereHeld(fishing(), used)]).toEqual(["Locked while something is under it: 1 recipe.", "Locked while something is under it: 1 rule set, 1 tile."]);
  });

  test("shows the texts it can say", () => {
    expect(textsOf("world", mine().steps)).not.toContain("missed");
    expect(textsOf("tiles", mine().steps)).toContain("unready");
    expect(textsOf("tiles", mine().steps)).not.toContain("stowed");
    expect(textsOf("tiles", fishing().steps)).toEqual(expect.arrayContaining(["missed", "strayed", "stowed"]));
    expect(textsOf("station", crafting().steps)).toEqual(expect.arrayContaining(["place", "trading"]));
    expect(textsOf("station", crafting().steps)).not.toContain("broke");
  });

  test("says what a player goes through", () => {
    expect(activitySummary(fishing(), data)).toEqual([
      "The player needs a tool in hand and casts a line, playing Cast.", "Waits 3 to 10 s for a bite, then 5 s to react. Reeling in takes 1 s or more, and it gets away after 60 s.", "Walking more than 64 px away takes the line in.",
      "They may be up to 256 px away.", "It cannot be done in combat.",
    ]);
    expect(activitySummary({ ...fishing(), steps: [...mine().steps, ...fishing().steps] }, data)[0]).toBe("The player needs a tool in hand and stands still for 3 seconds, then casts a line, playing Mine then Cast.");
    expect(activitySummary(crafting(), data)).toEqual(["The player stands still for the time of the recipe, playing Cast.", "The recipe says what it takes, gives and asks for.", "It cannot be done in combat."]);
    expect(activitySummary({ ...crafting(), steps: [...mine().steps, ...crafting().steps] }, data)[0]).toBe("The player stands still for 3 seconds and the time of the recipe in 2 steps, playing Mine then Cast.");
  });
});

test("a spot on tiles is used up for as long as it says, edited in seconds", () => {
  const draft = activityDraft({ ...data.activities[3], where: "tiles", spots: { rests: 300_000, around: 48 } });
  expect(draft.spots).toEqual({ rests: 300, around: 48 });
  expect(activityPacket(draft)).toMatchObject({ spots: { rests: 300_000, around: 48 } });
  expect(activitySummary(draft, data)).toContain("A spot that gave something is bare for that player for 300 seconds, with all of them within 48 px.");
  expect(activitySummary({ ...draft, spots: { rests: 0, around: 0 } }, data)).toContain("A spot is never used up: the same tile gives again and again.");
  expect(activityErrors({ ...draft, spots: { rests: 90_000, around: -1 } }, data)).toMatchObject({ "spots.rests": "It can stay bare for 0 to 86400 seconds.", "spots.around": "The distance must be a whole number from 0 to 4096." });
  expect(textsOf("tiles", draft.steps)).toContain("bare");
});

describe("a rule set", () => {
  const iron = () => ruleDraft(data.rules[0], data);

  test("a new one takes the profession's skill gain, and is of its activity", () => {
    expect(blankRule(data, { activity_id: 1, profession_id: 2 })).toMatchObject({ id: null, activity_id: 1, profession_id: 2, own_colors: false, colors: EASY });
    expect(blankRule(data, { profession_id: 2 }).activity_id).toBe(1);
    expect(ruleActivities(data, 1).map((one) => one.name)).toEqual(["Mine ore"]);
    expect(ruleActivities(data, null).map((one) => one.name)).toEqual(["Gathering", "Fishing", "Mine ore", "Dig"]);
    expect(withRuleProfession({ ...iron(), profession_id: 2 }, data)).toMatchObject({ activity_id: 1, colors: EASY });
    expect(withRuleProfession({ ...iron(), own_colors: true, profession_id: "" }, data)).toMatchObject({ activity_id: 4, colors: GAINS });
  });

  test("is sent with its own skill gain only when it has one, and with no skill when it has no profession", () => {
    expect(rulePacket({ ...iron(), tools: ["Pickaxe", ""] })).toEqual({
      id: 1, name: "Iron", activity_id: 4, profession_id: 1, required_skill: 50, tools: ["Pickaxe"], gives: [{ item: "Copper Ore", chance: 100, min: 1, max: 3, skill: 0 }], pick: "one", fail_chance: 0, fail_until: 0,
      colors: null, xp: 0, xp_gray: true, creatures: { types: [], named: [] }, skill_per_level: 0,
    });
    expect(rulePacket({ ...iron(), own_colors: true })).toMatchObject({ colors: GAINS });
    expect(rulePacket({ ...iron(), own_colors: true, profession_id: "" })).toMatchObject({ profession_id: null, required_skill: 0, colors: null });
  });

  test("the server's checks are run here first, under the same fields", () => {
    const errors = (over: Record<string, any>) => ruleErrors({ ...iron(), ...over }, data);
    expect(errors({})).toEqual({});
    expect(errors({ name: "copper" })).toEqual({ name: "That name is taken." });
    expect(errors({ activity_id: 5 })).toEqual({ activity_id: "Pick one of the profession's activities." });
    expect(errors({ activity_id: 3 })).toEqual({ activity_id: "Crafting goes by recipes, not rule sets." });
    expect(errors({ profession_id: 9 })).toEqual({ profession_id: "That profession does not exist." });
    expect(errors({ required_skill: 76 })).toEqual({ required_skill: "Mining only reaches 75 skill." });
    expect(errors({ tools: ["Pickaxe", "Shovel", "pickaxe"] })).toEqual({ "tools.1": "There is no item called Shovel.", "tools.2": "pickaxe is in the list twice." });
    expect(errors({ gives: [{ item: "", chance: 0, min: 3, max: 2, skill: 80 }] })).toEqual({
      "gives.0.item": "Pick an item.", "gives.0.chance": "The chance must be 0.01 to 100 %.", "gives.0.max": "The most can't be less than the least.", "gives.0.skill": "Mining only reaches 75 skill.",
    });
    expect(errors({ gives: [{ item: "Iron Ore", chance: 5, min: 1, max: 1, skill: 60 }] })).toEqual({ gives: "At least one item must be open at the skill needed." });
    expect(errors({ fail_chance: "", fail_until: 1.5, xp: -1 })).toEqual({
      fail_chance: "The chance to fail must be 0 to 100 %.", fail_until: "The skill at which none fails is a whole number from 0.", xp: "Experience must be a whole number from 0 to 1000000.",
    });
    expect(Object.keys(errors({ own_colors: true, colors: { ...GAINS, green: { after: 5, chance: 25, points: 1 } } }))).toEqual(["colors.green.after"]);
    expect(errors({ gives: [] })).toEqual({});
  });

  test("says what one try takes and gives", () => {
    expect(ruleSummary(iron(), data)).toEqual(["The player needs a Pickaxe in hand and stands still for 3 seconds, playing Mine.", "They need 50 Mining to mine it.", "Each try gives 1 to 3 Copper Ore."]);
    const rich = {
      ...iron(), tools: ["Pickaxe", "Iron Pick"], fail_chance: 20, fail_until: 60, xp: 10,
      gives: [{ item: "Iron Ore", chance: 60, min: 1, max: 1, skill: 0 }, { item: "Pebbles", chance: 20, min: 2, max: 2, skill: 0 }, { item: "Copper Ore", chance: 5, min: 1, max: 1, skill: 70 }],
    };
    expect(ruleSummary(rich, data)).toEqual([
      "The player needs a Pickaxe or an Iron Pick in hand and stands still for 3 seconds, playing Mine.", "They need 50 Mining to mine it.", "Each try gives one of: Iron Ore (75 %), 2 Pebbles (25 %).",
      "1 more opens with more skill.", "20 % of tries fail at that skill, and none from 60 on.", "Each success gives 10 experience, until it is gray to the player.",
    ]);
    expect(ruleSummary({ ...rich, tools: [""], profession_id: "", pick: "each" }, data).slice(0, 4)).toEqual([
      "The player needs a tool in hand and stands still for 3 seconds, playing Mine.", "It asks for a tool and none is picked, so nobody can do it yet.", "Anyone can mine it.", "Each try gives Iron Ore (60 %), and 2 Pebbles (20 %), and Copper Ore (5 %), each by its own chance.",
    ]);
  });
});

test("a rule set of something on tiles may name no tool: then it is for zones", () => {
  const pond = { ...ruleDraft(rule(7, "Pond", { activity_id: 2, profession_id: null, tools: [] }) as any, data) };
  expect(ruleErrors(pond, data)).toEqual({});
  expect(ruleSummary(pond, data).slice(0, 3)).toEqual(["The player needs a tool in hand and casts a line, playing Cast.", "Works only in zones, with the tools of the tile.", "Anyone can fish it."]);
  expect(activitySummary(activityDraft(data.activities[1]), { ...data, rules: [rule(7, "Pond", { activity_id: 2, tools: [] })] }).join()).not.toContain("Nobody");
  expect(ruleChoices({ ...data, rules: [rule(7, "Pond", { activity_id: 2 })] })).toEqual([]);
  expect(areaErrors({ ...blankArea(data), x: 1, y: 1, item: "Pebbles", rule_id: 7 }, { ...data, rules: [rule(7, "Pond", { activity_id: 2 })] })).toEqual({ rule_id: "Pick a rule set." });
});

describe("a gathering area", () => {
  const placed = () => ({ ...blankArea(data, { rule_id: 2 }), x: 10, y: 20 });

  test("a new one is on the admin's map, shown as what its rule set gives first", () => {
    expect(blankArea(data, { rule_id: 2 })).toMatchObject({ id: null, map: "overworld", x: null, item: "Copper Ore", rule_id: 2, size: 32 });
    expect(areaPacket(placed())).toEqual({ id: null, x: 10, y: 20, radius: 128, size: 32, item: "Copper Ore", rule_id: 2, max_nodes: 5, respawn_min_s: 60, respawn_max_s: 120, enabled: true, stays: false });
  });

  test("the server's checks are run here first, under the same fields", () => {
    const wrong = (over: Record<string, any>) => Object.keys(areaErrors({ ...placed(), ...over }, data));
    expect(wrong({})).toEqual([]);
    expect(wrong({ x: null, radius: 10, size: 300, max_nodes: 999, item: "Gold", rule_id: "" })).toEqual(["x", "radius", "size", "max_nodes", "item", "rule_id"]);
    expect(areaErrors({ ...placed(), respawn_min_s: 60, respawn_max_s: 30 }, data)).toEqual({ respawn_max_s: "Longest regrow can't be shorter than shortest regrow." });
  });

  test("a new one is not saved on another map than it was put on; one there is can be, from anywhere", () => {
    expect(areaErrors({ ...placed(), map: "caves" }, data)).toEqual({ x: "This is a spot on caves, and you are on overworld now. Use your position, or go back." });
    expect(areaErrors(data.areas[0], data)).toEqual({});
  });

  test("says where it is, and what is done there", () => {
    expect(areaNote(data.areas[0], data)).toBe("caves · Iron · 5 at once · regrow 1 min to 90 s");
    expect(areaNote(data.areas[2], data)).toContain("No rule set");
    expect(areaSummary(placed(), data)).toContain("They need Mining to mine it.");
    expect(areaSummary({ ...placed(), enabled: false, rule_id: null }, data).slice(2)).toEqual(["Pick a rule set: it says what they give and ask for.", "It is off: nothing spawns until it is turned on and saved."]);
    expect(ruleChoices(data)[0]).toEqual({ value: 1, label: "Iron · Mining · Mine ore" });
  });
});

const SKIN = 6, MEDITATE = 7;
const timing = { kind: "timing", text: "Cut", animation: null, face: true, zone: 20, cross: 1200, hits: 3, misses: 1, round: 10_000 };
const hides = (id: number, name: string, over: Record<string, any> = {}) => rule(id, name, { activity_id: SKIN, required_skill: 3, tools: [], creatures: { types: [{ type: "beast", from: 1, to: 10 }], named: [32] }, skill_per_level: 3, ...over });
/** The data with skinning, and something done anywhere, in the first profession. */
const wild = (rules: any[] = [], over: Record<string, any> = {}): any => ({
  ...data, professions: [profession(1, "Skinning", [SKIN, MEDITATE]), ...data.professions.slice(1)], rules: [...data.rules, ...rules],
  activities: [...data.activities, activity(SKIN, "Skin beasts", { where: "creatures", verb: "skin", steps: [step, timing], used_by: ["Skinning"] }), activity(MEDITATE, "Meditation", { where: "anywhere", verb: "meditate", used_by: ["Skinning"], ...over })],
});
const draftOf = (held: any, id: number) => activityDraft(held.activities.find((one: any) => one.id === id));

describe("a timing bar and a wait", () => {
  test("are edited in seconds and percent, and sent as the server reads them", () => {
    const draft = draftOf(wild(), SKIN);
    expect(draft.steps[1]).toMatchObject({ kind: "timing", text: "Cut", cross: 1.2, round: 10, zone: 20, hits: 3, misses: 1, animation: "" });
    expect(activityPacket(draft).steps[1]).toEqual(timing);
    expect(activityPacket({ ...draft, steps: [timingStep()] }).steps[0]).toEqual({ ...timing, text: "Steady", animation: "cast_*" });
    draft.success.wait = "60";
    draft.body.stays = 2.5;
    expect(activityPacket(draft)).toMatchObject({ where: "creatures", success: { wait: 60_000 }, failure: { wait: 0 }, body: { looted: true, who: "anyone", stays: 2500, goes: true }, usual: null });
  });

  test("the server's checks are run here first, under the same fields", () => {
    const held = wild(), draft = draftOf(held, SKIN);
    expect(activityErrors(draft, held)).toEqual({});
    expect(activityErrors({ ...draft, steps: [{ ...draft.steps[1], text: "", zone: 0, cross: 0, hits: 21, misses: -1, round: "" }], success: { ...draft.success, wait: -1 }, body: { ...draft.body, stays: 4000 } }, held)).toEqual({
      "steps.0.text": "The bar's text is missing.", "steps.0.zone": "The zone must be a whole number from 1 to 100.", "steps.0.cross": "The time must be above 0 and at most 600 seconds.",
      "steps.0.hits": "Hits must be a whole number from 1 to 20.", "steps.0.misses": "Misses must be a whole number from 0 to 20.", "steps.0.round": "The time must be above 0 and at most 600 seconds.",
      "success.wait": "The wait must be 0 to 604800 seconds.", "body.stays": "It can stay for 0 to 3600 seconds.",
    });
    // it can be anywhere, a recipe too
    expect(activityErrors({ ...activityDraft(data.activities[2]), steps: [draft.steps[1]] }, held)).toEqual({});
  });

  test("are said in words, with what it is done on", () => {
    const held = wild(), draft = draftOf(held, SKIN);
    Object.assign(draft.success, { wait: 60 });
    Object.assign(draft.failure, { wait: 60 });
    expect(activitySummary(draft, held)).toEqual([
      "The player stands still for 3 seconds, then hits a timing bar, playing Mine.", "Hit the zone 3 times, 1 miss allowed. Each press has 10 seconds.", "On dead creatures, once their loot is taken. Anyone can do it, and the body is gone then.",
      "A body stays 60 seconds for it at least.", "They may be up to 100 px away.", "It cannot be done in combat.", "Then wait 60 seconds before the next try.",
    ]);
    expect(activitySummary({ ...draft, failure: { ...draft.failure, wait: 1 } }, held).at(-1)).toBe("Then wait 60 seconds after a success, or 1 second after a failure.");
    expect(activitySummary({ ...draft, body: { looted: false, who: "group", stays: 0, goes: false } }, held).slice(2, 4)).toEqual(["On dead creatures. Only those who killed it can do it, and the body stays.", "They may be up to 100 px away."]);
    expect(activitySummary({ ...draft, steps: [{ ...draft.steps[1], hits: 1, misses: 0 }] }, held).slice(0, 2)).toEqual(["The player hits a timing bar, with no animation.", "Hit the zone once, no miss allowed. Each press has 10 seconds."]);
  });
});

describe("an activity done anywhere", () => {
  test("hides its reach, and has a usual rule set of its own", () => {
    const held = wild([rule(8, "Calm", { activity_id: MEDITATE })]), draft = draftOf(held, MEDITATE);
    expect(withWhere({ ...draft, reach: "" }, "anywhere").reach).toBe(100);
    expect(activityPacket({ ...draft, usual: 8 })).toMatchObject({ where: "anywhere", usual: 8 });
    expect(activityPacket({ ...draft, usual: "" }).usual).toBeNull();
    expect(activityPacket({ ...draft, where: "world", usual: 8 }).usual).toBeNull();
    expect(activityErrors({ ...draft, usual: 8 }, held)).toEqual({});
    expect(activityErrors({ ...draft, usual: 1 }, held)).toEqual({ usual: "Pick one of its own rule sets." });
  });

  test("says when nobody can do it: no usual rule set, and no zone", () => {
    const held = wild([rule(8, "Calm", { activity_id: MEDITATE })]), draft = draftOf(held, MEDITATE);
    expect(activitySummary(draft, held)).toContain("Nobody can do it yet: it has no usual rule set, and no zone has one for it.");
    expect(activitySummary({ ...draft, usual: 8 }, held)).toContain("From the professions window, wherever the player is. It goes by Calm where no zone has a rule set for it.");
    const zoned = wild([rule(8, "Calm", { activity_id: MEDITATE, zones: ["Temple on overworld"] })]);
    expect(activitySummary(draft, zoned)).toContain("From the professions window, only in zones with a rule set for it.");
    expect(activitySummary(draft, zoned).join()).not.toContain("px away");
  });

  test("lists its rule sets with their zones, and the usual one", () => {
    const held = wild([rule(8, "Calm", { activity_id: MEDITATE, zones: ["Temple on overworld"], usual: ["Meditation"], gives: [] }), rule(9, "Storm", { activity_id: MEDITATE, gives: [] })]);
    const [list, ...more] = sectionsOf(held, held.professions[0]).find((one) => one.label === "Meditation")!.lists;
    expect(more).toEqual([]);
    expect(list!.rows.map(({ name, note }) => [name, note])).toEqual([["Calm", "gives no item · usual, Temple on overworld"], ["Storm", "gives no item · not used yet"]]);
  });
});

describe("a rule set for dead creatures", () => {
  const held = wild([hides(8, "Hides")]), draft = (over: Record<string, any> = {}) => ({ ...ruleDraft(held.rules.at(-1), held), ...over });

  test("says which: types with levels, and creatures by name", () => {
    expect(creatureWords(draft(), held)).toBe("Beasts 1 to 10, Old Grizzly");
    expect(creatureWords({ creatures: { types: [{ type: "undead", from: 4, to: 4 }], named: [99] } }, held)).toBe("Undead 4, Gone (99)");
    expect(creatureWords({ creatures: { types: [], named: [] } }, held)).toBe("no creature yet");
    expect(creatureTypes(held, "critter")).toEqual([{ type: "beast", from: 3, to: 60 }, { type: "critter", from: 1, to: 1 }, { type: "undead", from: 8, to: 9 }]);
    const [list, ...more] = sectionsOf(held, held.professions[0]).find((one) => one.label === "Skin beasts")!.lists;
    expect(more).toEqual([]);
    expect(list!.rows[0]!.note).toBe("3 skill · Copper Ore · Beasts 1 to 10, Old Grizzly");
  });

  test("is sent and checked as the server reads it", () => {
    expect(rulePacket(draft({ skill_per_level: "2.5", creatures: { types: [{ type: "beast", from: "1", to: "10" }], named: ["32"] } }))).toMatchObject({ creatures: { types: [{ type: "beast", from: 1, to: 10 }], named: [32] }, skill_per_level: 2.5 });
    expect(ruleErrors(draft(), held)).toEqual({});
    const beast = { type: "beast", from: 1, to: 10 };
    expect(ruleErrors(draft({ skill_per_level: -1, creatures: { types: [beast, { type: "Beast", from: 10, to: 12 }, { type: "", from: 5, to: 2 }], named: [32, 32, ""] } }), held)).toEqual({
      "creatures.types.1.type": "Some of these levels are in the list already.", "creatures.types.2.type": "Pick a type.", "creatures.types.2.to": "The highest level can't be less than the lowest.",
      "creatures.named.1": "It is in the list twice.", "creatures.named.2": "Pick a creature.", skill_per_level: "The skill for each level is 0 to 1000.",
    });
    // one it names already may have been deleted since
    const kept = wild([hides(8, "Hides", { creatures: { types: [], named: [99] } })]);
    expect(ruleErrors(ruleDraft(kept.rules.at(-1), kept), kept)).toEqual({});
    // one for something in the world has none to check
    expect(ruleErrors({ ...ruleDraft(data.rules[0], data), creatures: { types: [{ type: "" }], named: [] }, skill_per_level: -1 }, data)).toEqual({});
  });

  test("the skill needed grows with the level, and an example says how", () => {
    expect(levelExample(draft({ creatures: { types: [{ type: "beast", from: 1, to: 8 }], named: [] } }), held)).toBe("A level 8 beast needs 24 Skinning.");
    expect(levelExample(draft({ creatures: { types: [], named: [32] }, skill_per_level: 0.5 }), held)).toBe("Old Grizzly at level 60 needs 32 Skinning.");
    expect(levelExample(draft({ skill_per_level: 0 }), held)).toBeNull();
    expect(ruleSummary(draft({ creatures: { types: [{ type: "beast", from: 1, to: 8 }], named: [] } }), held)).toContain("A level 8 beast needs 24 Skinning.");
    expect(ruleSummary(draft(), held)).toContain("Old Grizzly at level 60 needs 180 Skinning, and Skinning only reaches 75: nobody can do it there.");
  });

  test("warns of none, and of another that covers the same creature in the same way", () => {
    expect(ruleSummary(draft({ creatures: { types: [], named: [] } }), held)).toContain("It is for no creature yet, so it is never used. Pick some.");
    const said = (one: any, other: any) => {
      const both = wild([hides(8, "Hides", { creatures: one }), hides(9, "Furs", { creatures: other })]);
      return [ruleSummary(ruleDraft(both.rules.at(-1), both), both), activitySummary(draftOf(both, SKIN), both)].map((lines) => lines.filter((line) => line.includes("both")));
    };
    const types = (type: string, from: number, to: number) => ({ types: [{ type, from, to }], named: [] }), names = (...named: number[]) => ({ types: [], named });
    expect(said(types("beast", 1, 5), types("beast", 5, 9))).toEqual([["Hides and Furs are both for beasts of level 5. The older one, Hides, is used."], ["Hides and Furs are both for beasts of level 5. The older one, Hides, is used."]]);
    expect(said(names(31, 32), names(32))).toEqual([["Hides and Furs are both for Old Grizzly. The older one, Hides, is used."], ["Hides and Furs are both for Old Grizzly. The older one, Hides, is used."]]);
    // one by name comes before one by type, so these two do not meet
    expect(said(types("beast", 1, 60), names(32))).toEqual([[], []]);
    expect(said(types("beast", 1, 5), types("undead", 1, 5))).toEqual([[], []]);
  });
});

describe("an object", () => {
  const chest = () => ({ ...blankArea(data, { rule_id: 2, object: true }), x: 10, y: 20 });

  test("is one node on an exact spot, with no radius to set", () => {
    expect(areaPacket(chest())).toMatchObject({ radius: 0, max_nodes: 1, x: 10, y: 20, stays: false });
    expect(areaErrors(chest(), data)).toEqual({});
    expect(areaErrors({ ...chest(), x: "" }, data)).toEqual({ x: "X must be a whole number from 0 to 1000000." });
    expect(areaErrors({ ...blankArea(data, { rule_id: 2 }), x: 1, y: 1, radius: 10 }, data)).toHaveProperty("radius");
    expect(areaNote(chest(), data)).toBe("overworld · Copper · object · back in 1 min to 2 min");
    expect(areaSummary(chest(), data).slice(0, 2)).toEqual(["It stands at (10, 20), on each layer of overworld. It looks like Copper Ore.", "Once used, it is back in 1 min to 2 min."]);
  });

  test("and an area can stay once used, with nothing to regrow, and a warning when nobody has to wait", () => {
    const stays = { ...chest(), stays: true, respawn_min_s: "", respawn_max_s: 5 };
    expect(areaErrors(stays, data)).toEqual({});
    expect(areaPacket(stays)).toMatchObject({ stays: true, respawn_min_s: 60, respawn_max_s: 120 });
    expect(areaNote({ ...data.areas[0], stays: true }, data)).toBe("caves · Iron · 5 at once · stays");
    expect(areaSummary(stays, data)[1]).toBe("It stays once it was used, for everyone.");
    const warning = "Nothing makes a player wait between tries, so it can be used without end. Set a wait on Mine ore.";
    expect(areaSummary(stays, data)).toContain(warning);
    const waits = { ...data, activities: data.activities.map((one: any) => (one.id === 4 ? { ...one, success: { ...one.success, wait: 1000 } } : one)) };
    expect(areaSummary(stays, waits)).not.toContain(warning);
    const placed = { ...data, areas: [area(1, { stays: true })] };
    expect(activitySummary(mine(), placed)).toContain("Something it is done on stays once used, and it has no wait: it can be used without end.");
  });

  test("is added beside areas", () => {
    const [, places] = worldLists(data, data.activities[3], 1);
    expect(places).toMatchObject({ kind: "areas", title: "Areas and objects", add: "Add area", also: { add: "Add object", preset: { rule_id: 2, object: true } } } as any);
  });
});

test("each place shows the texts it can say", () => {
  const texts = (where: any, steps: any[] = [step]) => textsOf(where, steps);
  expect(texts("creatures")).toEqual(expect.arrayContaining(["unlooted", "notyours", "unready", "lost", "waiting"]));
  for (const key of ["gone", "far", "lost", "unlooted"]) expect(texts("anywhere")).not.toContain(key);
  expect(texts("anywhere")).toEqual(expect.arrayContaining(["unready", "waiting"]));
  expect([texts("world"), texts("tiles"), texts("station")].every((all) => all.includes("waiting") && !all.includes("notyours"))).toBe(true);
});

test("a craft with no timing bar cannot fail: what is left of a failure's fields keeps nobody from saving", () => {
  const craft = activityDraft(data.activities[2]), left = { ...craft, failure: { message: "x".repeat(300), tool_chance: 0, wait: -1 } };
  expect(activityErrors(left, data)).toEqual({});
  expect(activityPacket(left).failure).toEqual({ message: "", tool_chance: 0, wait: 0 });
  expect(activitySummary({ ...craft, failure: { ...craft.failure, wait: 60 } }, data).join()).not.toContain("failure");
  expect(Object.keys(activityErrors({ ...left, steps: [timingStep()] }, data))).toEqual(["failure.message", "failure.wait"]);
});

test("the warning before deleting a rule set says when it is an activity's usual one, which keeps it", () => {
  expect(ruleWarning({ usual: [] })).toEqual(["This cannot be undone.", "One that an area, an object, a tile or a zone still goes by is not deleted."]);
  expect(ruleWarning({ usual: ["Meditation"] })[1]).toBe("It is the usual rule set of Meditation, so it is not deleted: pick another usual one there first.");
  expect(ruleWarning({ usual: ["Meditation", "Prayer"] })[1]).toBe("It is the usual rule set of Meditation and Prayer, so it is not deleted: pick another usual one there first.");
});
