import { coinWords } from "./toolfields.js";
import { button, card, count, el, tag } from "./toolkit.js";
import { NEW_RECIPE_SECONDS, learnedByChoices, recipePacket, validateRecipe, withProfession, withResult } from "./professioneditorrules.js";
import { activityOf, recipeActivities, recipeActivity } from "./activityrules.js";
import { clone, entry, grid, named, problem, professionChoices, professionNamed, renderOwnGains, stack, type EditorData, type Material, type Page, type Tab } from "./professiontab.js";

// The Recipes part: what a recipe takes and makes, where it is made, the profession and skill it needs, and how it is learned.

const BINDINGS = [{ value: "none", label: "Does not bind" }, { value: "soulbound", label: "Soulbound" }, { value: "equip", label: "Binds when equipped" }];

const stationName = (data: EditorData, id: string) => (id ? data.stationKinds.find((kind) => kind.id === id)?.label ?? id : "Anywhere");
const makes = (recipe: { result_item: string; result_quantity: unknown }) => `${Number(recipe.result_quantity) > 1 ? `${recipe.result_quantity} ` : ""}${recipe.result_item || "the item it makes"}`;

/** How many recipes are made at a station, in words. */
export const recipesAt = (data: EditorData, station: string) => count(data.recipes.filter((recipe) => recipe.station === station).length, "recipe");

export const recipesTab: Tab = {
  kind: "recipes",
  idle: "Pick a recipe from the list on the left, or make a new one.",
  rows: (data) => data.recipes.map((recipe) => {
    const profession = professionNamed(data, recipe.profession_id);
    return {
      id: recipe.id, name: recipe.name, note: `${stationName(data, recipe.station)} · makes ${makes(recipe)}`, search: `${recipe.name} ${recipe.result_item}`,
      tags: profession ? [tag(`${profession.name} ${recipe.required_skill}`)] : recipe.learned_by === "item" ? [tag("Learned")] : [],
    };
  }),
  draftOf(id, data) {
    const recipe = data.recipes.find((held) => held.id === id);
    if (!recipe) return null;
    return {
      ...clone(recipe), recipe_item: recipe.recipe_items[0] ?? "", craft_seconds: recipe.craft_ms / 1000, own_colors: recipe.colors !== null,
      colors: clone(recipe.colors ?? professionNamed(data, recipe.profession_id)?.gains ?? data.defaults.gains),
      activity_id: recipeActivity(data, recipe.profession_id, recipe.activity_id),
    };
  },
  blank(data, preset) {
    const draft = {
      id: null, name: "New Recipe", station: data.stationKinds[0]?.id ?? "", materials: [{ item: "", quantity: 1 }], result_item: "", result_quantity: 1,
      profession_id: null, required_skill: 0, learned_by: "known", train_cost: 0, own_colors: false, colors: clone(data.defaults.gains), tools: [], craft_seconds: NEW_RECIPE_SECONDS, xp: 0, xp_gray: true,
      result_sellable: true, result_binding: "none", recipe_item: "", activity_id: recipeActivity(data, preset?.profession_id, preset?.activity_id),
    };
    return withProfession(draft, professionNamed(data, preset?.profession_id) ?? null, data);
  },
  nameOf: (draft) => String(draft.name ?? ""),
  idOf: (draft) => draft.id,
  validate: validateRecipe,
  save: { packet: "PROFESSION_EDITOR_SAVE_RECIPE", data: recipePacket },
  remove: {
    packet: "PROFESSION_EDITOR_DELETE_RECIPE",
    warning: () => ["This cannot be undone.", "Players who learned it forget it. Recipe items that taught it stay in their bags, and using one says the recipe no longer exists."],
  },

  render(main, draft, page) {
    const { data } = page;
    const items = () => named(data.items);

    const made = activityOf(data, draft.activity_id), timed = !made || made.steps.some((step) => step.kind === "cast" && step.recipe_time);
    const general = grid(card(main, "Recipe", "Its name, where it is made and how long that takes").body);
    general.appendChild(page.field({ key: "name", label: "Name", type: "text", maxLength: 64, hint: "Must be unique." }, "name", draft));
    general.appendChild(page.field({
      key: "station", label: "Made at", type: "select", asText: true, rerender: true, hint: "Anywhere: from the professions window.",
      options: () => [{ value: "", label: "Anywhere" }, ...data.stationKinds.map((kind) => ({ value: kind.id, label: kind.label }))],
    }, "station", draft));
    general.appendChild(page.field({ key: "craft_seconds", label: "Time to craft one", type: "number", min: 0, max: data.limits.craftMsMax / 1000, step: 0.5, unit: "seconds", hint: timed ? "0: at once, with no cast bar." : `Not used: ${made!.name} has no bar of the recipe's time.` }, "craft_seconds", draft));

    const needs = grid(card(main, "Profession", "Who can make it, and how they learn it").body);
    const profession = professionNamed(data, draft.profession_id);
    needs.appendChild(page.field({ key: "profession_id", label: "Profession", type: "select", options: professionChoices(data, "None"), rerender: true }, "profession_id", draft,
      () => Object.assign(draft, withProfession(draft, professionNamed(data, draft.profession_id) ?? null, data), { activity_id: recipeActivity(data, draft.profession_id, draft.activity_id) })));
    const open = recipeActivities(data, draft.profession_id);
    if (open.length > 1) {
      needs.appendChild(page.field({ key: "activity_id", label: "Activity", type: "select", rerender: true, options: () => open.map((one) => ({ value: one.id, label: one.name })), hint: "How it is made." }, "activity_id", draft));
    }
    if (profession) needs.appendChild(page.field({ key: "required_skill", label: `Required ${profession.name}`, type: "number", min: 0, step: 1 }, "required_skill", draft));
    needs.appendChild(page.field({ key: "learned_by", label: "Learned by", type: "select", options: () => learnedByChoices(draft.profession_id), rerender: true }, "learned_by", draft));
    if (draft.learned_by === "trainer") needs.appendChild(page.field({ key: "train_cost", label: "What trainers ask for it", type: "money" }, "train_cost", draft));
    if (draft.learned_by === "item") {
      needs.appendChild(page.field({
        key: "recipe_item", label: "Recipe item", type: "asset", assets: () => named(data.consumables), noIcons: true, searchFirst: true, rerender: true,
        hint: "The consumable that teaches it. None picked: saving makes \"Recipe: {name}\".",
      }, "recipe_item", draft));
    }

    const result = grid(card(main, "Makes", "The item it gives, and that item's options").body);
    result.appendChild(page.field({ key: "result_item", label: "Item", type: "asset", assets: items, noIcons: true, searchFirst: true, rerender: true }, "result_item", draft,
      () => Object.assign(draft, withResult(draft, data.itemOptions))));
    result.appendChild(page.field({ key: "result_quantity", label: "How many", type: "number", min: 1, max: data.limits.quantityMax, step: 1 }, "result_quantity", draft));
    result.appendChild(page.field({ key: "result_sellable", label: "Vendors buy it", type: "switch", rerender: true, hint: "Saved on the item itself." }, "result_sellable", draft));
    result.appendChild(page.field({ key: "result_binding", label: "Binding", type: "select", options: () => BINDINGS, rerender: true, hint: "Saved on the item itself." }, "result_binding", draft));

    const takes = stack(card(main, "Materials", `What one craft takes: 1 to ${data.limits.materialsMax}`).body);
    problem(takes, page.error("materials"));
    (draft.materials as Material[]).forEach((material, index) => {
      const row = entry(takes, 2, `material ${index + 1}`, () => {
        draft.materials.splice(index, 1);
        page.changed("materials");
      });
      row.dataset.material = String(index);
      row.appendChild(page.field({ key: "item", label: `Material ${index + 1}`, type: "asset", assets: items, noIcons: true, searchFirst: true }, `materials.${index}.item`, material));
      row.appendChild(page.field({ key: "quantity", label: "How many", type: "number", min: 1, max: data.limits.quantityMax, step: 1 }, `materials.${index}.quantity`, material));
    });
    if (draft.materials.length < data.limits.materialsMax) {
      takes.appendChild(button("Add material", () => {
        draft.materials.push({ item: "", quantity: 1 });
        page.changed();
      }, { icon: "plus", add: true }));
    }

    renderTools(main, draft, page);
    const gives = grid(card(main, "Experience", "What each craft gives the character, beside the skill").body);
    gives.appendChild(page.field({ key: "xp", label: "Experience", type: "number", min: 0, max: data.limits.rule.xp, step: 1 }, "xp", draft));
    if (profession) gives.appendChild(page.field({ key: "xp_gray", label: "None once it is gray", type: "switch", hint: "Gray: too easy for the player's skill." }, "xp_gray", draft));
    if (profession) renderOwnGains(card(main, "Skill gain", "What a craft teaches, the further the player's skill is past the one required").body, page, draft, "recipe");
  },

  summary(draft, data) {
    const profession = professionNamed(data, draft.profession_id);
    const lines = [`${draft.station ? `Made at: ${stationName(data, draft.station)}` : "Made anywhere, from the professions window"}. It takes its materials and gives ${makes(draft)}.`];
    const tools = (draft.tools as string[]).filter(Boolean);
    if (tools.length) lines.push(`The player must have ${tools.join(" and ")} with them. It is not used up.`);
    if (profession) lines.push(`It needs ${draft.required_skill || 0} ${profession.name}.`);
    if (Number(draft.xp) > 0) lines.push(`Each craft gives ${draft.xp} experience${profession && draft.xp_gray ? ", until it is gray to the player" : ""}.`);
    if (draft.learned_by === "known") lines.push("Every player knows it.");
    else if (draft.learned_by === "skill") lines.push(`Every player with that much ${profession?.name ?? "skill"} knows it.`);
    else if (draft.learned_by === "trainer") lines.push(`${profession?.name ?? "Its"} trainers teach it for ${coinWords(draft.train_cost)}.`);
    else if (String(draft.recipe_item ?? "").trim()) lines.push(`Players must learn it first, by using ${draft.recipe_item}.`);
    else lines.push(`Players must learn it first. Saving makes the item Recipe: ${String(draft.name ?? "").trim() || "its name"}, which teaches it, if no item does yet.`);
    lines.push(draft.result_sellable === false ? "Vendors do not buy what it makes." : "Vendors buy what it makes.");
    if (draft.result_binding === "soulbound") lines.push("What it makes is soulbound: it cannot be traded, mailed or sold at the auction house.");
    if (draft.result_binding === "equip") lines.push("What it makes binds to its player the first time it is worn.");
    return lines;
  },
};

function renderTools(main: HTMLElement, draft: any, page: Page): void {
  const { data } = page;
  const tools = stack(card(main, "Tools", `What the player must have with them, and keeps: up to ${data.limits.toolsMax}`).body);
  // Each is a name on its own, so the field is given something that holds it.
  (draft.tools as string[]).forEach((name, index) => {
    const row = entry(tools, 2, `tool ${index + 1}`, () => {
      draft.tools.splice(index, 1);
      page.changed("tools");
    });
    const held = { name };
    row.appendChild(page.field({ key: "name", label: `Tool ${index + 1}`, type: "asset", assets: () => named(data.items), noIcons: true, searchFirst: true }, `tools.${index}`, held, () => { draft.tools[index] = held.name; }));
  });
  if (draft.tools.length === 0) tools.appendChild(el("p", "tl-why", "None: its materials are enough."));
  if (draft.tools.length < data.limits.toolsMax) {
    tools.appendChild(button("Add tool", () => {
      draft.tools.push("");
      page.changed();
    }, { icon: "plus", add: true }));
  }
}
