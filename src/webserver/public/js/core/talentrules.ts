// Talent trees, as the Specialization window (talenttab.ts) and the class editor (talenteditor.ts) draw them: what is
// open, what a click makes of a build, and the lines and words shown. The server runs the same rules (its
// systems/talenttree.ts) and is the one that counts. No DOM, so the tests load it alone.

/** The rank and the option taken of each talent. */
export type TalentPicks = Record<string, [rank: number, option: number]>;
export interface TalentGate { row: number; points: number }
/** What every node of a tree has, in the game and in the editor. */
export interface TalentPlace { id: string; row: number; column: number; ranks: number; needs: string[]; options: unknown[] }
export interface TalentShape { gates: TalentGate[]; nodes: TalentPlace[] }

export interface TalentOptionView {
  name: string; text: string; icon: string | null;
  /** The first spell it teaches. */
  spell: { name: string; level: number; description: string } | null;
}
export interface TalentNodeView extends TalentPlace { options: TalentOptionView[] }
export interface TalentTreeView { id: number; name: string; gates: TalentGate[]; nodes: TalentNodeView[]; picks: TalentPicks }
/** TALENTS: what the server says of the trees of the player's class. */
export interface TalentsInfo { current: number | null; level: number; points: number; changeCost: number; trees: TalentTreeView[] }

/** A heading over some of a tree's columns; `shared`: these talents are the class's, not the subclass's own. */
export interface TalentHeading { shared: boolean; from: number; to: number; row: number }

/** The headings of a tree in which some columns hold what every tree of the class has. None when the two are mixed, or when there is nothing to tell apart. */
export function headingsOf(trees: TalentTreeView[], tree: TalentTreeView): TalentHeading[] {
  const others = trees.filter((t) => t !== tree && t.nodes.length > 0), said = (n: TalentNodeView) => JSON.stringify(n.options.map((o) => [o.name, o.text]));
  if (others.length === 0) return [];
  const isShared = (n: TalentNodeView) => others.every((t) => t.nodes.some((o) => o.id === n.id && said(o) === said(n)));
  const out: TalentHeading[] = [];
  for (const column of [...new Set(tree.nodes.map((n) => n.column))].sort((a, b) => a - b)) {
    const here = tree.nodes.filter((n) => n.column === column), shared = isShared(here[0]), row = Math.min(...here.map((n) => n.row)), last = out[out.length - 1];
    if (here.some((n) => isShared(n) !== shared)) return [];
    if (last?.shared === shared) Object.assign(last, { to: column, row: Math.min(last.row, row) });
    else out.push({ shared, from: column, to: column, row });
  }
  return out.length > 1 ? out : [];
}

export const spent = (picks: TalentPicks): number => Object.values(picks).reduce((sum, [rank]) => sum + rank, 0);

const spentAbove = (tree: TalentShape, picks: TalentPicks, row: number): number =>
  tree.nodes.reduce((sum, n) => sum + (n.row < row ? picks[n.id]?.[0] ?? 0 : 0), 0);

/** The points a gate still asks for. */
export const gateLeft = (tree: TalentShape, picks: TalentPicks, gate: TalentGate): number => Math.max(0, gate.points - spentAbove(tree, picks, gate.row));

/** Whether a node is at its last rank. */
export const isFull = (picks: TalentPicks, node: TalentPlace): boolean => (picks[node.id]?.[0] ?? 0) >= node.ranks;

/** Whether a node can have points with the rest of the build as it is. */
export function isOpen(tree: TalentShape, picks: TalentPicks, node: TalentPlace): boolean {
  if (tree.gates.some((gate) => node.row >= gate.row && gateLeft(tree, picks, gate) > 0)) return false;
  return node.needs.length === 0 || node.needs.some((id) => tree.nodes.some((n) => n.id === id && isFull(picks, n)));
}

/** What a tree allows of a build with so many points: from the top down, without what is not open, not there or not paid for. */
export function allowedPicks(tree: TalentShape, picks: TalentPicks, points: number): TalentPicks {
  const out: TalentPicks = {};
  const wanted = [...tree.nodes].filter((n) => picks[n.id]).sort((a, b) => a.row - b.row || a.column - b.column);
  let left = points;
  for (let more = true; more;) {
    more = false;
    for (const n of wanted) {
      if (out[n.id] || !isOpen(tree, out, n)) continue;
      const [rank, option] = picks[n.id];
      const has = Math.min(rank, n.ranks, left);
      if (has < 1) continue;
      out[n.id] = [has, option < n.options.length ? option : 0];
      left -= has;
      more = true;
    }
  }
  return out;
}

export const samePicks = (a: TalentPicks, b: TalentPicks): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([id, [rank, option]]) => b[id]?.[0] === rank && b[id]?.[1] === option);

/** Whether going from one build to another takes points back. */
export const takesBack = (from: TalentPicks, to: TalentPicks): boolean =>
  Object.entries(from).some(([id, [rank, option]]) => (to[id]?.[0] ?? 0) < rank || to[id][1] !== option);

/** A build with one more point in a talent, or with its other option. The same build when that cannot be. */
export function withPoint(tree: TalentShape, picks: TalentPicks, id: string, option: number, points: number): TalentPicks {
  const node = tree.nodes.find((n) => n.id === id);
  if (!node) return picks;
  const [rank, taken] = picks[id] ?? [0, option];
  if (rank > 0 && taken !== option) return { ...picks, [id]: [rank, option] };
  if (rank >= node.ranks || spent(picks) >= points || !isOpen(tree, picks, node)) return picks;
  return { ...picks, [id]: [rank + 1, option] };
}

/** A build with one point less in a talent, and without all that hung on it. */
export function withoutPoint(tree: TalentShape, picks: TalentPicks, id: string): TalentPicks {
  const held = picks[id];
  if (!held) return picks;
  const { [id]: _gone, ...rest } = picks;
  return allowedPicks(tree, held[0] > 1 ? { ...rest, [id]: [held[0] - 1, held[1]] } : rest, spent(picks));
}

/** The shape a talent is drawn in: a square teaches a spell, an octagon is a pick between two, a circle is always on. */
export const shapeOf = (node: { options: Array<{ spell?: unknown; spells?: unknown[] }> }): "choice" | "spell" | "passive" =>
  node.options.length > 1 ? "choice" : node.options[0]?.spell || node.options[0]?.spells?.length ? "spell" : "passive";

/** The words of a talent at a rank: "{4}" is 4 for each rank. */
export const wordsAt = (text: string, rank: number): string =>
  String(text ?? "").replace(/\{(\d+(?:\.\d+)?)\}/g, (_all, one) => String(Number((Number(one) * rank).toFixed(2))));

/** The columns a tree uses, from the first to the last. */
export function columnsOf(tree: TalentShape): { first: number; count: number } {
  const all = tree.nodes.map((n) => n.column);
  const first = Math.min(...all), last = Math.max(...all);
  return all.length ? { first, count: last - first + 1 } : { first: 1, count: 1 };
}

/** What a talent says under its name: what it does now, and what the next rank makes of it. */
export function tooltipLines(node: TalentNodeView, option: number, rank: number): string {
  const shown = node.options[option];
  if (!shown) return "";
  const lines = [wordsAt(shown.text, Math.max(1, rank))];
  if (rank > 0 && rank < node.ranks && wordsAt(shown.text, rank + 1) !== lines[0]) lines.push(`Next rank: ${wordsAt(shown.text, rank + 1)}`);
  if (shown.spell) lines.push(shown.spell.description);
  return lines.filter(Boolean).join("\n\n");
}

/** The line right under the name: its rank, or what it takes to open it. */
export function rankLine(tree: TalentShape, picks: TalentPicks, node: TalentNodeView, option: number): string {
  const [rank, taken] = picks[node.id] ?? [0, option];
  const spell = node.options[option]?.spell;
  const parts = [spell ? `Teaches a spell${spell.level > 1 ? ` (level ${spell.level})` : ""}` : "", node.options.length > 1 && rank > 0 && taken !== option ? "Not picked" : node.ranks > 1 || rank ? `Rank ${rank} of ${node.ranks}` : ""];
  if (!rank && !isOpen(tree, picks, node)) {
    // of the closed lines above it, the last one is what it waits for
    const gate = [...tree.gates].sort((a, b) => b.row - a.row).find((g) => node.row >= g.row && gateLeft(tree, picks, g) > 0);
    parts.push(gate ? `Needs ${gate.points} points spent above its line` : "Needs a finished talent that leads to it");
  }
  return parts.filter(Boolean).join(" \u00b7 ");
}

/** The lines of a tree, from each talent to those under it, in cells. */
export const linesOf = (tree: TalentShape): Array<{ from: TalentPlace; to: TalentPlace }> =>
  tree.nodes.flatMap((to) => to.needs.flatMap((id) => {
    const from = tree.nodes.find((n) => n.id === id);
    return from ? [{ from, to }] : [];
  }));
