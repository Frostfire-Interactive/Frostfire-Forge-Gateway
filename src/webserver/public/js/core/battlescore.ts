import type { Side } from "./battlestate.js";

/** The score of a battle, sorted and told in words. Pure: the pages that show it are in battlepages.ts. */

export interface ScoreRow { name: string; side: Side; className: string; spec: string; kills: number; deaths: number; assists: number; damage: number; healing: number; flags: number; here: boolean }
export type SortKey = "name" | "className" | "kills" | "assists" | "deaths" | "damage" | "healing" | "flags";
export interface Sorting { by: SortKey; /** Backwards: the least first, or Z to A. */ turned: boolean }

export const COLUMNS: ReadonlyArray<[key: SortKey, label: string]> = [
  ["name", "Player"], ["className", "Class"], ["kills", "Kills"], ["assists", "Assists"], ["deaths", "Deaths"], ["damage", "Damage"], ["healing", "Healing"], ["flags", "Flags"],
];
const words = (key: SortKey): key is "name" | "className" => key === "name" || key === "className";
const usual = (a: ScoreRow, b: ScoreRow) => b.kills - a.kills || b.damage + b.healing - (a.damage + a.healing) || a.name.localeCompare(b.name);

/** The rows of a side, or of both: numbers with the most first, names and classes from A to Z. Those who are even stand by their kills. */
export function sortedScore(rows: readonly ScoreRow[], side: Side | null, { by, turned }: Sorting): ScoreRow[] {
  const way = turned ? -1 : 1;
  const order = (a: ScoreRow, b: ScoreRow): number => (words(by) ? a[by].localeCompare(b[by]) || (by === "className" ? a.spec.localeCompare(b.spec) : 0) : (b[by] as number) - (a[by] as number));
  return rows.filter((row) => side === null || row.side === side).sort((a, b) => way * order(a, b) || usual(a, b));
}
/** What a press on a heading makes of the order: the column's own first, turned round when it is that already. */
export const sortedBy = (now: Sorting, by: SortKey): Sorting => ({ by, turned: now.by === by && !now.turned });

export const many = (n: number): string => Math.round(n).toLocaleString("en-US");
export const count = (n: number, one: string, more: string): string => `${many(n)} ${n === 1 ? one : more}`;
export const shownName = (name: string): string => (/^guest_/i.test(name) ? "Guest" : name.charAt(0).toUpperCase() + name.slice(1));
export const calling = ({ className, spec }: Pick<ScoreRow, "className" | "spec">): string => [spec, className].filter(Boolean).join(" ");

const FEATS: ReadonlyArray<["kills" | "damage" | "healing" | "assists" | "flags", string]> = [["kills", "Most kills"], ["damage", "Most damage"], ["healing", "Most healing"], ["assists", "Most assists"], ["flags", "Most flags"]];
/** Who did the most of what, without what nobody did. */
export function feats(rows: readonly ScoreRow[]): Array<{ label: string; row: ScoreRow; value: number }> {
  return FEATS.flatMap(([key, label]) => {
    const row = sortedScore(rows, null, { by: key, turned: false })[0];
    return row && row[key] > 0 ? [{ label, row, value: row[key] }] : [];
  });
}

/** What a kind of place is called, and what it is worth to a side. */
export function objectiveText({ kind, count: n, worth, every }: { kind: string; count: number; worth: number; every: number }): [name: string, words: string] {
  const lose = worth > 0 ? `: they lose ${count(worth, "reinforcement", "reinforcements")}` : "";
  switch (kind) {
    case "commander": return ["Commander", "Slay the enemy's commander to win the battle."];
    case "captain": return [n > 2 ? "Captains" : "Captain", `Slay the enemy's captain${lose}.`];
    case "tower": return [count(n, "tower", "towers"), `Destroy an enemy tower${lose}.`];
    case "graveyard": return [count(n, "graveyard", "graveyards"), "The side that holds one respawns there."];
    default: return [count(n, "supply point", "supply points"), worth > 0 ? `Holding one gives ${count(worth, "reinforcement", "reinforcements")} every ${count(every, "second", "seconds")}.` : "Held by the side that takes its flag."];
  }
}

/** What the line under the score says of the time on its clock, and when the dead come back. */
export function hudNote(phase: string, riseMs: number | null, dead: boolean): string {
  if (phase === "preparing") return "The battle begins soon";
  if (phase === "over") return "The battle is over";
  const seconds = dead && riseMs !== null ? Math.ceil(riseMs / 1000) : 0;
  return seconds > 0 ? `Respawning in ${seconds}` : "";
}

/** How many wait for a battle the player can come into, and how many it takes: they wait for all of those at once. */
export function waitingFor(grounds: ReadonlyArray<{ waiting: number; minPlayers: number; locked: string | null }>): { waiting: number; needed: number } {
  const open = grounds.filter((one) => !one.locked), from = open.length ? open : grounds;
  return { waiting: Math.max(0, ...from.map((one) => one.waiting)), needed: from.length ? Math.min(...from.map((one) => one.minPlayers)) * 2 : 0 };
}
