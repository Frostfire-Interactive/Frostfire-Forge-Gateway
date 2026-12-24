interface ClassSpellView { spell: string; level: number }

/**
 * A class's spells as a player gets them: the ranks of a spell (a spell's `replaces` names the rank before it, as the
 * engine's systems/spellranks.ts reads it) are one spell, the first, learned at the level of the lowest rank the class has.
 */
export function withoutRanks(spells: ClassSpellView[], rows: { name: string; replaces?: string | null }[]): ClassSpellView[] {
  const before = new Map(rows.map((row) => [String(row.name).toLowerCase(), row]));
  const shown = new Map<string, { spell: string; level: number }>();
  for (const entry of spells) {
    const seen = new Set<string>();
    let name = entry.spell;
    for (let row = before.get(name.toLowerCase()); row?.replaces && !seen.has(row.name); row = before.get(row.replaces.toLowerCase())) {
      const lower = before.get(row.replaces.toLowerCase());
      if (!lower) break;
      seen.add(row.name);
      name = lower.name;
    }
    const held = shown.get(name);
    if (!held) shown.set(name, { spell: name, level: entry.level });
    else held.level = Math.min(held.level, entry.level);
  }
  return [...shown.values()];
}
