import type { OfferedRecipe } from "./craftingrules.js";

// The rules of the professions window (professions.ts) and the trainer window (trainer.ts), and what a recipe item asks
// for (tooltip.ts). No imports but types, so the tests load it alone.

export interface HeldProfession {
  id: number;
  name: string;
  iconUrl: string | null;
  description: string;
  kind: "primary" | "secondary";
  rank: string;
  skill: number;
  cap: number;
  nextRank: { name: string; skill: number; level: number } | null;
  /** The names of what is done in it. */
  activities?: string[];
  /** What of it is done anywhere, from the professions window. */
  starts?: Start[];
}
/** An activity done anywhere. `wait`: how long (ms) until the player can do it again, when it was sent. */
export interface Start { id: number; name: string; wait: number }
/** Something training asks for, in words, and whether the player has it. */
export interface Need { text: string; met: boolean }
/** A player's professions as the server sends them (PROFESSIONS). */
export interface ProfessionsView {
  professions: HeldProfession[];
  recipes: OfferedRecipe[];
  teaches: Array<{ recipe: number; profession: string; skill: number }>;
  primaryMax: number;
  /** The most that can be made in one go. */
  countMax: number;
  /** What is done anywhere and belongs to no profession. */
  starts?: Start[];
}
export interface TrainerOffer {
  kind: "rank" | "recipe";
  id: number;
  name: string;
  iconUrl: string | null;
  /** In copper. */
  cost: number;
  state: "available" | "locked" | "known";
  reason: string | null;
  /** All it asks for, met or not. */
  needs: Need[];
}

/** What learning from a recipe item needs, and whether the player has it. Null for an item that asks for nothing. */
export function requirementLine(item: any, view: ProfessionsView | null): { text: string; met: boolean } | null {
  const needs = item?.teaches_recipe ? view?.teaches.find((held) => held.recipe === Number(item.teaches_recipe)) : undefined;
  if (!needs || !view) return null;
  const skill = view.professions.find((held) => held.name === needs.profession)?.skill;
  return { text: `Requires ${needs.profession} (${needs.skill})`, met: skill !== undefined && skill >= needs.skill };
}

/** What is done in a profession, or nothing when that is only what it is called. */
export function practiceLine({ name, activities = [] }: Pick<HeldProfession, "name" | "activities">): string {
  return activities.length === 1 && activities[0]!.toLowerCase() === name.toLowerCase() ? "" : activities.join(", ");
}

/** A wait in its two largest units, rounded up to the second. */
export function waitWords(ms: number): string {
  let left = Math.ceil(ms / 1000);
  const parts: string[] = [];
  for (const [unit, size] of [["d", 86_400], ["h", 3600], ["min", 60], ["s", 1]] as const) {
    if (parts.length || left >= size) parts.push(left >= size ? `${Math.floor(left / size)} ${unit}` : "");
    left %= size;
  }
  return parts.slice(0, 2).filter(Boolean).join(" ");
}

/** The button of an activity done anywhere, `since` ms after its wait was sent. */
export function startButton({ name, wait }: Start, since: number): { text: string; can: boolean } {
  const left = wait - since;
  return left > 0 ? { text: `${name} in ${waitWords(left)}`, can: false } : { text: name, can: true };
}

/** How full a profession's skill bar is, in percent. */
export const skillShare = ({ skill, cap }: Pick<HeldProfession, "skill" | "cap">): number => (cap > 0 ? Math.min(100, (skill / cap) * 100) : 0);

/** What the next rank asks of the player, all of it, and whether a trainer can teach it now. Null at the last rank. */
export function nextRankNeeds({ name, nextRank, skill }: HeldProfession, level: number): { name: string; needs: Need[]; ready: boolean } | null {
  if (!nextRank) return null;
  const needs = [
    ...(nextRank.level > 1 ? [{ text: `Level ${nextRank.level}`, met: level >= nextRank.level }] : []),
    ...(nextRank.skill > 0 ? [{ text: `${name} (${nextRank.skill})`, met: skill >= nextRank.skill }] : []),
  ];
  return { name: nextRank.name, needs, ready: needs.every((need) => need.met) };
}

/** The player's professions in their two kinds, with how many more primary ones they can learn. A kind with nothing to show is left out. */
export function professionGroups({ professions, primaryMax }: ProfessionsView): Array<{ title: string; count: string; held: HeldProfession[]; free: number }> {
  const of = (kind: HeldProfession["kind"]) => professions.filter((held) => held.kind === kind);
  const primary = of("primary");
  const free = Math.max(0, primaryMax - primary.length);
  // Primary only while there are some or room for some; Secondary always (there is no limit to them, so always room).
  return [
    ...(primary.length > 0 || free > 0 ? [{ title: "Primary", count: `${primary.length} / ${primaryMax}`, held: primary, free }] : []),
    { title: "Secondary", count: "", held: of("secondary"), free: 0 },
  ];
}

/** The recipes of a profession, or those of none. */
export const recipesOf = (recipes: OfferedRecipe[], profession: string | null): OfferedRecipe[] => recipes.filter((recipe) => recipe.profession === profession);

/** Where a recipe is made, in words, or null when it is made anywhere. `label` names a station the map has told of. */
export function madeWhere(station: string, label: (id: string) => string | null): string | null {
  if (!station) return null;
  const name = label(station);
  return name ? `Made at ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}` : "Made at a station";
}

export const dropQuestion = ({ name, skill }: HeldProfession): string =>
  `Give up ${name}? You lose your skill of ${skill}, its ranks and the recipes you learned for it. This cannot be undone.`;

/** Whether an offer can be bought with `purse` copper, and what is said beside it, other than what it asks for (`needs`). */
export function offerRow(offer: TrainerOffer, purse: number): { can: boolean; note: string | null } {
  if (offer.state === "known") return { can: false, note: "Known" };
  if (offer.state === "locked") return { can: false, note: offer.needs?.some((need) => !need.met) ? null : offer.reason };
  return purse >= offer.cost ? { can: true, note: null } : { can: false, note: "You cannot afford that." };
}
