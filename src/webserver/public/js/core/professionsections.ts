import { activityOf, areaNote, creatureWords, ruleOf, type ActivityView, type RuleView } from "./activityrules.js";
import type { KindId } from "./professioneditorrules.js";
import type { EditorData, ProfessionView } from "./professiontab.js";

// The tabs inside a profession and what each lists: one per activity, with the records of that profession the activity
// goes by. What names no profession is under "No profession", listed the same way.

/** The row of what belongs to no profession, under the professions. */
export const NO_PROFESSION = "none";

export interface SectionRow { id: number; name: string; note: string; item?: string; off?: boolean }
export interface SectionList {
  kind: KindId;
  title: string;
  lead: string;
  add: string;
  empty: string;
  rows: SectionRow[];
  /** What a new one added here starts with. */
  preset: Record<string, unknown>;
  /** A second way to add one. */
  also?: { add: string; preset: Record<string, unknown> };
  /** Why none can be added here yet. */
  wait?: string;
}
export interface Section { id: string; label: string; activity?: ActivityView; lists: SectionList[] }

const LEARNED: Record<string, string> = { skill: "known at its skill", trainer: "from a trainer", item: "from a recipe item", known: "known by everyone" };
export const sectionId = (activityId: number) => `activity-${activityId}`;

const bySkill = <T extends { required_skill: number; name: string }>(list: T[]) => [...list].sort((a, b) => a.required_skill - b.required_skill || a.name.localeCompare(b.name));
const skillNote = (skill: number, more: string[]) => [skill ? `${skill} skill` : "", ...more].filter(Boolean).join(" · ");

/** The recipes of a profession made by an activity; with none, those in no other list (`seen`). */
function recipeList(data: EditorData, profession: number | null, activity: ActivityView | null, seen: ReadonlySet<number> = new Set()): SectionList {
  const made = (recipe: EditorData["recipes"][number]) => (activity ? recipe.activity_id === activity.id || (recipe.activity_id === null && activity.builtin === "crafting") : !seen.has(recipe.id));
  return {
    kind: "recipes", title: "Recipes", lead: "By the skill they need", add: "New recipe", empty: "It has no recipe yet.", preset: { profession_id: profession, ...(activity && { activity_id: activity.id }) },
    rows: bySkill(data.recipes.filter((recipe) => recipe.profession_id === profession && made(recipe))).map((recipe) => ({
      id: recipe.id, name: recipe.name, item: recipe.result_item, note: skillNote(recipe.required_skill, [LEARNED[recipe.learned_by] ?? ""]),
    })),
  };
}

/** Where a rule set is in the game: "12 tiles, Harbor on overworld". */
const placedWords = ({ areas, tiles, zones, usual }: RuleView, nowhere: string): string =>
  [usual.length ? "usual" : "", areas ? `${areas} place${areas === 1 ? "" : "s"}` : "", tiles ? `${tiles} tile${tiles === 1 ? "" : "s"}` : "", ...zones].filter(Boolean).join(", ") || nowhere;
/** The same, or for one on dead creatures, which: "Beasts 1 to 10, Old Grizzly". */
const useWords = (data: EditorData, where: ActivityView["where"], rule: RuleView): string =>
  (where === "creatures" ? creatureWords(rule, data) : placedWords(rule, where === "anywhere" ? "not used yet" : "not placed yet"));

/** What is done with a first rule set. */
const FIRST: Record<ActivityView["where"], string> = {
  world: "Make one, then place it with an area or an object.", tiles: "Make one, then mark tiles with it in the map editor.", creatures: "Make one, and pick its creatures there.",
  anywhere: "Make one, then pick it as the usual one on the activity's page, or for a zone in the map editor.", station: "",
};

/** The list of places in the world, with what a new one starts with. */
export const placesList = (preset: Record<string, unknown>) => ({
  kind: "areas" as const, title: "Areas and objects", lead: "Circles on the maps where it can be done, and things on exact spots", add: "Add area", preset, also: { add: "Add object", preset: { ...preset, object: true } },
});

const areaRow = (data: EditorData) => (area: EditorData["areas"][number]): SectionRow => ({ id: area.id, name: area.item, item: area.item, note: areaNote(area, data), off: !area.enabled });

/** The rule sets of an activity that are of a profession (null: of none; undefined: all), and for one in the world the areas that go by them. */
export function worldLists(data: EditorData, activity: ActivityView, profession?: number | null): SectionList[] {
  const rules = bySkill(data.rules.filter((rule) => rule.activity_id === activity.id && (profession === undefined || rule.profession_id === profession)));
  const ids = new Set(rules.map((rule) => rule.id));
  const lists: SectionList[] = [
    {
      kind: "rules", title: "Rule sets", lead: "What each kind of spot asks for and gives", add: "New rule set", empty: `It has no rule set yet. ${FIRST[activity.where]}`,
      preset: { activity_id: activity.id, profession_id: profession ?? null },
      rows: rules.map((rule) => ({
        id: rule.id, name: rule.name, item: rule.gives[0]?.item,
        note: skillNote(rule.required_skill, [rule.gives.map((give) => give.item).join(", ") || "gives no item", useWords(data, activity.where, rule)]),
      })),
    },
    {
      ...placesList({ rule_id: rules[0]?.id }), empty: "It is nowhere in the world yet.",
      rows: data.areas.filter((area) => area.rule_id !== null && ids.has(area.rule_id)).map(areaRow(data)),
      ...(rules.length ? {} : { wait: "Make a rule set first: areas and objects go by one." }),
    },
  ];
  return activity.where === "world" ? lists : lists.slice(0, 1);
}

/** What is listed on an open activity's own page. `draft`: where it is done as picked now, which may not be saved yet. */
export function listsUnder(data: EditorData, draft: Pick<ActivityView, "id" | "where">): SectionList[] {
  const held = data.activities.find((activity) => activity.id === draft.id);
  return held && draft.where !== "station" ? worldLists(data, { ...held, where: draft.where }) : [];
}

/** What an activity has under it: its recipes, or its rule sets and areas. */
const listsOf = (data: EditorData, activity: ActivityView, profession: number | null): SectionList[] =>
  (activity.where === "station" ? [recipeList(data, profession, activity)] : worldLists(data, activity, profession));

/** The tabs of a profession, or of what names none (null). */
export function sectionsOf(data: EditorData, profession: ProfessionView | null): Section[] {
  const of = profession?.id ?? null;
  const section = (activity: ActivityView): Section => ({
    id: sectionId(activity.id), label: activity.name, activity,
    lists: listsOf(data, activity, of),
  });
  const has = profession
    ? profession.activities.flatMap((id) => activityOf(data, id) ?? [])
    // An activity no profession has is only found here.
    : data.activities.filter((activity) => activity.where === "station"
      || activity.used_by.length === 0 || data.rules.some((rule) => rule.activity_id === activity.id && rule.profession_id === null));
  const sections = has.map(section);
  // What names the profession is listed though its activity was never added to it.
  const lone = recipeList(data, of, null, new Set(sections.flatMap((one) => one.lists.filter((list) => list.kind === "recipes").flatMap((list) => list.rows.map((row) => row.id)))));
  if (lone.rows.length) sections.push({ id: lone.kind, label: lone.title, lists: [lone] });
  if (profession) return [{ id: "general", label: "General", lists: [] }, { id: "ranks", label: "Ranks and skill", lists: [] }, ...sections];
  const lost = data.areas.filter((area) => !ruleOf(data, area.rule_id));
  if (lost.length) {
    sections.push({
      id: "lost", label: "Areas without rules",
      lists: [{ kind: "areas", title: "Areas without a rule set", lead: "Nothing spawns in them until each is given one", add: "New area", empty: "", rows: lost.map(areaRow(data)), preset: {} }],
    });
  }
  return sections;
}

/** Where a record inside the professions is listed: the profession (or none) and its tab. */
export function homeOf(data: EditorData, kind: KindId, draft: any): { id: number | typeof NO_PROFESSION; section: string } {
  const rule = kind === "areas" ? ruleOf(data, draft.rule_id) : kind === "rules" ? draft : null;
  const wanted = Number(kind === "areas" ? rule?.profession_id : draft.profession_id) || null;
  const profession = data.professions.find((one) => one.id === wanted) ?? null;
  const sections = sectionsOf(data, profession);
  const lists = (one: Section) => one.lists.filter((list) => list.kind === kind);
  const found = sections.find((one) => lists(one).some((list) => list.rows.some((row) => row.id === draft.id))) ?? sections.find((one) => one.activity?.id === Number(rule ? rule.activity_id : draft.activity_id))
    ?? (rule ? undefined : sections.find((one) => lists(one).length));
  return { id: profession?.id ?? NO_PROFESSION, section: (found ?? sections[0])?.id ?? "" };
}
