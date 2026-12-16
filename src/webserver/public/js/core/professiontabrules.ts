import { activityOf, blankRule, capital, creatureTypes, levelExample, ruleActivities, ruleDraft, ruleErrors, ruleOf, rulePacket, ruleSummary, ruleWarning, withRuleProfession, type ActivityView } from "./activityrules.js";
import { areaRows, entry, grid, itemChoices, line, problem, professionChoices, professionNamed, renderList, renderOwnGains, stack, type Page, type Tab } from "./professiontab.js";
import { placesList } from "./professionsections.js";
import { button, card, el } from "./toolkit.js";

// A rule set: what one kind of spot asks for and gives. Copper and iron are two rule sets of one way of mining. Areas go
// by one, and it is listed in the profession it is of.

export const rulesTab: Tab = {
  kind: "rules",
  idle: "Pick a rule set in the profession it is of.",
  rows: (data) => data.rules.map((rule) => ({ id: rule.id, name: rule.name, note: "", search: rule.name })),
  draftOf(id, data) {
    const rule = ruleOf(data, id);
    return rule ? ruleDraft(rule, data) : null;
  },
  blank: (data, preset) => blankRule(data, preset),
  nameOf: (draft) => String(draft.name ?? ""),
  idOf: (draft) => draft.id,
  imageOf: (draft, data) => data.itemIcons[draft.gives[0]?.item] ?? null,
  validate: ruleErrors,
  save: { packet: "PROFESSION_EDITOR_SAVE_RULE", data: rulePacket, done: "The next try goes by it." },
  remove: { packet: "PROFESSION_EDITOR_DELETE_RULE", warning: ruleWarning },

  render(main, draft, page) {
    const { data } = page, limits = data.limits.rule, profession = professionNamed(data, draft.profession_id), activity = activityOf(data, draft.activity_id);
    const general = grid(card(main, "Rule set", "Who can do it").body);
    general.appendChild(page.field({ key: "name", label: "Name", type: "text", maxLength: limits.name, hint: "Only seen here: \"Iron\", \"Rich iron\"." }, "name", draft));
    general.appendChild(page.field({ key: "profession_id", label: "Profession", type: "select", options: professionChoices(data, "None: anyone can"), rerender: true }, "profession_id", draft,
      () => Object.assign(draft, withRuleProfession(draft, data))));
    const open = ruleActivities(data, draft.profession_id);
    general.appendChild(page.field({
      key: "activity_id", label: "Activity", type: "select", rerender: true, options: () => open.map((one) => ({ value: one.id, label: one.name })),
      hint: open.length ? "How it is done." : `${profession?.name ?? "This"} has no activity with rule sets yet. Add one with + Activity.`,
    }, "activity_id", draft));
    const dead = activity?.where === "creatures", example = el("p", "tl-why"), say = () => {
      const said = levelExample(draft, data);
      example.textContent = said ?? "";
      example.hidden = !said;
    };
    if (profession) general.appendChild(page.field({ key: "required_skill", label: `Required ${profession.name}`, type: "number", min: 0, step: 1, hint: dead ? "For a creature of level 1." : undefined }, "required_skill", draft, say));

    if (dead) renderCreatures(main, draft, page, profession?.name, example, say);
    if (activity && activity.tool !== "none") renderTools(main, draft, page, activity);
    renderGives(main, draft, page, !!profession);

    const failing = grid(card(main, "Failing", profession ? "How often a try fails. It falls evenly from the required skill on" : "How often a try fails").body);
    failing.appendChild(page.field({ key: "fail_chance", label: profession ? "At the required skill" : "Of all tries", type: "number", min: 0, max: 100, step: 1, unit: "%" }, "fail_chance", draft));
    if (profession) failing.appendChild(page.field({ key: "fail_until", label: "None fails from", type: "number", min: 0, step: 1, unit: "skill" }, "fail_until", draft));

    const xp = grid(card(main, "Experience", "What a success gives the character, beside the skill").body);
    xp.appendChild(page.field({ key: "xp", label: "Experience", type: "number", min: 0, max: limits.xp, step: 1 }, "xp", draft));
    if (profession) xp.appendChild(page.field({ key: "xp_gray", label: "None once it is gray", type: "switch", hint: "Gray: too easy for the player's skill." }, "xp_gray", draft));

    if (profession) renderOwnGains(card(main, "Skill gain", "What a success teaches, the further the player's skill is past the one required").body, page, draft, "rule set");
    if (draft.id !== null && activity?.where === "tiles") {
      const rows = el("div", "tl-rows");
      line(rows, "Tiles", draft.tiles ? `${draft.tiles} of them, marked in the map editor.` : "None yet. Mark them in the map editor, under Activities.");
      line(rows, "Zones", draft.zones.length ? draft.zones.join(", ") : "None. A zone can have a rule set of its own, picked in the map editor.");
      card(main, "Where it is", "Tiles of tilesets, and zones of maps").body.appendChild(rows);
    } else if (draft.id !== null && activity?.where === "anywhere") {
      const rows = el("div", "tl-rows");
      line(rows, "Usual", draft.usual.length ? "It is what counts where no zone has another." : "No. It can be picked as the usual one on the activity's page.", button("Open the activity", () => page.open("activities", activity.id), { small: true }));
      line(rows, "Zones", draft.zones.length ? draft.zones.join(", ") : "None. A zone can have a rule set of its own, picked in the map editor.");
      card(main, "Where it counts", "Everywhere, or in zones of maps").body.appendChild(rows);
    } else if (draft.id !== null && activity?.where === "world") renderList(main, { ...placesList({ rule_id: draft.id }), lead: "Where it is in the world", empty: "Nowhere yet.", rows: areaRows(data, draft.id) }, page);
  },

  summary: ruleSummary,
};

/** The dead creatures it is for: types with their levels, and creatures by name. `example`: what a level asks for, kept right by `say`. */
function renderCreatures(main: HTMLElement, draft: any, page: Page, profession: string | undefined, example: HTMLElement, say: () => void): void {
  const { data } = page, limits = data.limits.rule, { types, named } = draft.creatures as { types: any[]; named: Array<number | ""> };
  const part = stack(card(main, "Creatures", "The dead ones it is for. One picked by name comes before its type").body);
  problem(part, page.error("creatures.types"));
  problem(part, page.error("creatures.named"));
  types.forEach((one, index) => {
    const at = `creatures.types.${index}`, offered = creatureTypes(data, one.type);
    const row = entry(part, 3, `type ${index + 1}`, () => {
      types.splice(index, 1);
      page.changed("creatures.types");
    });
    row.appendChild(page.field({
      key: "type", label: `Type ${index + 1}`, type: "select", asText: true, rerender: true, options: () => offered.map(({ type }) => ({ value: type, label: capital(type) })),
    }, `${at}.type`, one, () => {
      // the levels its creatures have, to go on from
      const has = offered.find(({ type }) => type === one.type);
      if (has) Object.assign(one, { from: has.from, to: has.to });
    }));
    row.appendChild(page.field({ key: "from", label: "Lowest level", type: "number", min: 1, max: data.limits.activity.level, step: 1 }, `${at}.from`, one, say));
    row.appendChild(page.field({ key: "to", label: "Highest level", type: "number", min: 1, max: data.limits.activity.level, step: 1 }, `${at}.to`, one, say));
  });
  named.forEach((id, index) => {
    const row = entry(part, 2, `creature ${index + 1}`, () => {
      named.splice(index, 1);
      page.changed("creatures.named");
    });
    const held = { id }, known = data.creatures.map((one) => ({ value: one.id, label: `${one.name} (level ${one.from === one.to ? one.to : `${one.from} to ${one.to}`})` }));
    const offered = !id || known.some((one) => one.value === id) ? known : [...known, { value: id, label: `Gone (${id})` }];
    row.appendChild(page.field({ key: "id", label: `Creature ${index + 1}`, type: "asset", assets: () => offered, noIcons: true, rerender: true }, `creatures.named.${index}`, held, () => { named[index] = Number(held.id) || ""; }));
  });
  if (!types.length && !named.length) part.appendChild(el("p", "tl-why", "None yet: until then it is never used."));
  const [first] = creatureTypes(data), more = el("div", "tl-fields tl-fields-2");
  if (types.length < limits.types && first) more.appendChild(button("Add type", () => {
    const { type, from, to } = creatureTypes(data).find((one) => !types.some((held) => held.type === one.type)) ?? { ...first, type: "" };
    types.push({ type, from, to });
    page.changed();
  }, { icon: "plus", add: true }));
  if (named.length < limits.creatures && data.creatures.length) more.appendChild(button("Add creature", () => {
    named.push("");
    page.changed();
  }, { icon: "plus", add: true }));
  if (more.childElementCount) part.appendChild(more);
  if (!data.creatures.length) part.appendChild(el("p", "tl-why", "There are no creatures yet. They are made in the Creature Editor."));
  if (!profession) return;
  grid(part).appendChild(page.field({ key: "skill_per_level", label: "More skill for each level", type: "number", min: 0, max: limits.perLevel, step: 0.5, wide: true, hint: "For each one past the first. 0: the same for all of them." }, "skill_per_level", draft, say));
  say();
  part.appendChild(example);
}

function renderTools(main: HTMLElement, draft: any, page: Page, activity: ActivityView): void {
  const { data } = page, tools = stack(card(main, "Tools", `Any one of these will do, ${activity.tool === "hand" ? "in hand" : "in the bags"}`).body);
  problem(tools, page.error("tools"));
  // Each is a name on its own, so the field is given something that holds it.
  (draft.tools as string[]).forEach((name, index) => {
    const row = entry(tools, 2, `tool ${index + 1}`, () => {
      draft.tools.splice(index, 1);
      page.changed("tools");
    });
    const held = { name };
    row.appendChild(page.field({ key: "name", label: `Tool ${index + 1}`, type: "asset", assets: itemChoices(data), fallback: "box", searchFirst: true }, `tools.${index}`, held, () => { draft.tools[index] = held.name; }));
  });
  if (!draft.tools.some(Boolean)) tools.appendChild(el("p", "tl-why", activity.where === "tiles" ? "With none it works only in zones, with the tools of the tile." : "Pick one: until then nobody can do it."));
  if (draft.tools.length < data.limits.rule.tools) {
    tools.appendChild(button("Add tool", () => {
      draft.tools.push("");
      page.changed();
    }, { icon: "plus", add: true }));
  }
}

function renderGives(main: HTMLElement, draft: any, page: Page, skilled: boolean): void {
  const { data } = page, limits = data.limits.rule;
  const part = card(main, "Gives", `What a success can give: up to ${limits.gives} items`);
  const gives = stack(part.body);
  problem(gives, page.error("gives"));
  if (draft.gives.length > 1) {
    gives.appendChild(page.field({
      key: "pick", label: "How they are picked", type: "segmented", rerender: true, options: () => [{ value: "one", label: "One of them" }, { value: "each", label: "Each on its own" }],
      hint: draft.pick === "each" ? "Each has its own chance: a try can give all of them, or nothing." : "A try gives one. Their chances count against each other.",
    }, "pick", draft));
  }
  (draft.gives as any[]).forEach((give, index) => {
    const at = `gives.${index}`;
    const row = entry(gives, 3, `item ${index + 1}`, () => {
      draft.gives.splice(index, 1);
      page.changed("gives");
    });
    row.appendChild(page.field({ key: "item", label: `Item ${index + 1}`, type: "asset", assets: itemChoices(data), fallback: "box", searchFirst: true }, `${at}.item`, give));
    row.appendChild(page.field({ key: "min", label: "Least", type: "number", min: 1, max: limits.quantity, step: 1 }, `${at}.min`, give));
    row.appendChild(page.field({ key: "max", label: "Most", type: "number", min: 1, max: limits.quantity, step: 1 }, `${at}.max`, give));
    row.appendChild(page.field({ key: "chance", label: "Chance", type: "number", min: limits.chanceMin, max: 100, step: 1, unit: "%" }, `${at}.chance`, give));
    if (skilled) row.appendChild(page.field({ key: "skill", label: "Skill to get it", type: "number", min: 0, step: 1 }, `${at}.skill`, give));
  });
  if (draft.gives.length === 0) gives.appendChild(el("p", "tl-why", "No item. It can still give skill and experience."));
  if (draft.gives.length < limits.gives) {
    gives.appendChild(button("Add item", () => {
      draft.gives.push({ item: "", chance: draft.gives.length ? 10 : 100, min: 1, max: 1, skill: 0 });
      page.changed();
    }, { icon: "plus", add: true }));
  }
}
