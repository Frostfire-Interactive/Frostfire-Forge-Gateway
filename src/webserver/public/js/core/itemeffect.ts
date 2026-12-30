// The effect a consumable gives for a time, in words. The engine's systems/itemeffects.ts reads the same fields. No imports,
// so the tests load it alone.

const STATS: ReadonlyArray<readonly [string, string, string]> = [
  ["stat_damage", "Damage", ""],
  ["stat_healing", "Healing", ""],
  ["stat_armor", "Armor", "%"],
  ["stat_health", "Health", ""],
  ["stat_mana", "Mana", ""],
  ["stat_critical_chance", "Critical Chance", "%"],
  ["stat_critical_damage", "Critical Damage", "%"],
  ["stat_avoidance", "Avoidance", "%"],
  ["stat_resilience", "Resilience", ""],
];

const whole = (value: unknown): number => Math.trunc(Number(value) || 0);

/** How long that is: "30 minutes", "1 hour 30 minutes", "45 seconds". */
export function lengthWords(seconds: number): string {
  const units: Array<[number, string]> = [[Math.floor(seconds / 3600), "hour"], [Math.floor((seconds % 3600) / 60), "minute"], [seconds % 60, "second"]];
  return units.filter(([amount]) => amount > 0).map(([amount, unit]) => `${amount} ${unit}${amount === 1 ? "" : "s"}`).join(" ");
}

/** What using an item gives for a time: "+12 Damage and +2% Critical Chance for 30 minutes". Null for one that gives nothing. */
export function effectText(item: any): string | null {
  const seconds = whole(item?.effect_seconds);
  if (item?.type !== "consumable" || seconds <= 0) return null;
  const parts = STATS.filter(([key]) => whole(item[key]) !== 0).map(([key, label, unit]) => `${whole(item[key]) > 0 ? "+" : ""}${whole(item[key])}${unit} ${label}`);
  if (parts.length === 0) return null;
  const last = parts.pop()!;
  return `${parts.length > 0 ? `${parts.join(", ")} and ` : ""}${last} for ${lengthWords(seconds)}`;
}
