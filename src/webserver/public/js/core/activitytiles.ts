// The tiles marked for activities and the rule sets of zones, as the map editor has them (tileeditorbridge.ts, zonemap.ts).
// No imports but types, so the tests load it alone.
import type { ClientZone } from "./zonelogic.js";

/** What a tile is marked with for an activity: its rule set (null: it has none, zones decide), and whether a zone's rule set comes first. */
export interface Mark { rule: number | null; zones: boolean }
/** A rule set to pick from, what it gives and its tools in words. */
export interface RuleChoice { id: number; name: string; activity: number; profession: string | null; gives: string; tools: string }
/** What the server tells of them (TILE_ACTIVITY_DATA). `grounds`: the rule set each fishing ground of before became. */
export interface MarkData {
  marks: Array<{ tileset: string; id: number; activity: number } & Mark>;
  /** Those done on tiles, and those done anywhere, which only zones have rule sets for. */
  activities: Array<{ id: number; name: string; where?: string }>;
  rules: RuleChoice[];
  grounds: Record<string, number>;
}
/** What zones need of it. */
export type RuleData = Pick<MarkData, "activities" | "rules" | "grounds">;

/** What was sent, or nothing where something is missing. */
export function readMarkData(raw: any): MarkData {
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  return { marks: list(raw?.marks), activities: list(raw?.activities), rules: list(raw?.rules), grounds: raw?.grounds && typeof raw.grounds === "object" ? raw.grounds : {} };
}

// ----------------------------------------------------------------- marked tiles

/** The activities tiles are marked for. */
export const tileActivities = (data: Pick<MarkData, "activities"> | null): MarkData["activities"] => (data?.activities ?? []).filter((activity) => activity.where !== "anywhere");

const found = new WeakMap<MarkData, Map<string, Map<number, Mark>>>();

/** The tiles of a tileset marked for an activity, by their id. */
export function marksOf(data: MarkData, activity: number, tileset: string): ReadonlyMap<number, Mark> {
  let held = found.get(data);
  if (!held) {
    held = new Map();
    for (const { tileset: of, id, activity: what, rule, zones } of data.marks) {
      const key = `${what} ${of}`;
      let tiles = held.get(key);
      if (!tiles) held.set(key, (tiles = new Map()));
      tiles.set(id, { rule, zones });
    }
    found.set(data, held);
  }
  return held.get(`${activity} ${tileset}`) ?? new Map();
}

export const markOf = (data: MarkData, activity: number, tileset: string, id: number): Mark | null => marksOf(data, activity, tileset).get(id) ?? null;

/** A mark as text: tiles alike in all of it are alike (picked together). */
export const markKey = (mark: Mark | null): string => (mark ? `${mark.rule ?? "zones"}${mark.zones ? "" : " fixed"}` : "");

/** The mark tiles have in common: null when they differ, "none" when none of them has one. */
export function sameMark(data: MarkData, activity: number, tileset: string, ids: Iterable<number>): Mark | "none" | null {
  const held = marksOf(data, activity, tileset), marks = [...ids].map((id) => held.get(id) ?? null);
  if (marks.some((mark) => markKey(mark) !== markKey(marks[0]!))) return null;
  return marks[0] ?? "none";
}

const ruleOf = (data: Pick<MarkData, "rules">, id: number): RuleChoice | undefined => data.rules.find((rule) => rule.id === id);
/** A rule set's name; one that is gone says so. */
export const ruleName = (data: Pick<MarkData, "rules">, id: number): string => ruleOf(data, id)?.name ?? `Gone (${id})`;

/** What a rule set is, in words: its name, what it gives and what is used. */
export function ruleWords(data: Pick<MarkData, "rules">, id: number): string {
  const rule = ruleOf(data, id);
  return rule ? `${rule.name} · ${rule.gives || "gives nothing"} · ${rule.tools ? `with ${rule.tools}` : "no tool of its own"}` : ruleName(data, id);
}

export function markWords(mark: Mark | null, data: Pick<MarkData, "rules">): string {
  if (!mark) return "not marked";
  if (mark.rule === null) return "only in zones with a rule set";
  return `${ruleWords(data, mark.rule)}${mark.zones ? "" : " · the same in every zone"}`;
}

/** The rule sets of an activity to pick from, the one picked now among them even when it is gone. `none` is what no rule set is called. */
export function ruleChoices(data: RuleData, activity: number, current: number | null, none: string): Array<{ value: string; label: string }> {
  const rules = data.rules.filter((rule) => rule.activity === activity);
  const twice = (name: string) => rules.filter((rule) => rule.name.toLowerCase() === name.toLowerCase()).length > 1;
  const choices = [{ value: "", label: none }, ...rules.map((rule) => ({ value: String(rule.id), label: twice(rule.name) && rule.profession ? `${rule.name} (${rule.profession})` : rule.name }))];
  if (current !== null && !rules.some((rule) => rule.id === current)) choices.push({ value: String(current), label: ruleName(data, current) });
  return choices;
}

/** One change of a save (TILE_ACTIVITY_SAVE): what tiles are marked with for an activity, or null to take it off them. */
export const markChange = (tileset: string, ids: number[], activity: number, mark: Mark | null) =>
  ({ tileset, ids, activity, mark: mark && { rule: mark.rule, zones: mark.rule === null || mark.zones } });

const VIEWS = ["paint", "sounds", "activities", "footprints", "waves", "snow", "reflect"] as const;
export type View = (typeof VIEWS)[number];

/** The tab to open: the one open last, but for Activities while nothing is done on tiles (or it is not known yet). */
export function openView(kept: string | null, data: Pick<MarkData, "activities"> | null): View {
  const view = kept === "fishing" ? "activities" : VIEWS.find((one) => one === kept) ?? "paint";
  return view === "activities" && !tileActivities(data).length ? "paint" : view;
}

// ------------------------------------------------------------------------ zones

/** The rule sets of a zone: those picked for it, or the one its fishing ground of before became. */
function rulesOf(zone: ClientZone, data: RuleData): number[] {
  if (zone.rules) return zone.rules;
  const rule = zone.fishing ? data.grounds[String(zone.fishing)] : undefined;
  return rule ? [rule] : [];
}

const withRules = (zone: ClientZone, rules: number[]): ClientZone => {
  const { fishing: _before, ...next } = zone;
  return { ...next, rules };
};

/** The rule set a zone has for an activity, or null. */
export const zoneRule = (zone: ClientZone, activity: number, data: RuleData): number | null =>
  rulesOf(zone, data).find((id) => ruleOf(data, id)?.activity === activity) ?? null;

/** A copy of a zone with another rule set for an activity, or none. Those of the other activities stay. */
export function withZoneRule(zone: ClientZone, activity: number, rule: number | null, data: RuleData): ClientZone {
  const others = rulesOf(zone, data).filter((id) => ruleOf(data, id)?.activity !== activity && id !== rule);
  return withRules(zone, rule === null ? others : [...others, rule]);
}

/** The rule sets a zone names that there are no more. Which activity they were of is not known. */
export const goneRules = (zone: ClientZone, data: RuleData): number[] => rulesOf(zone, data).filter((id) => !ruleOf(data, id));

export const withoutGone = (zone: ClientZone, data: RuleData): ClientZone => withRules(zone, rulesOf(zone, data).filter((id) => ruleOf(data, id)));
