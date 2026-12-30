// How a level reads beside the player's own, the same for creatures and other players.

/** The grey level formula: whatever is at or below this level is trivial. */
export function greyLevel(playerLevel: number): number {
  if (playerLevel <= 5) return 0;
  if (playerLevel <= 39) return playerLevel - Math.floor(playerLevel / 10) - 5;
  if (playerLevel <= 59) return playerLevel - Math.floor(playerLevel / 5) - 1;
  return playerLevel - 9;
}

export function levelColor(level: number, playerLevel: number): string {
  const diff = level - playerLevel;
  if (diff >= 5) return "#ff2020";
  if (diff >= 3) return "#ff8040";
  if (diff >= -2) return "#ffff00";
  if (level > greyLevel(playerLevel)) return "#40c040";
  return "#808080";
}
