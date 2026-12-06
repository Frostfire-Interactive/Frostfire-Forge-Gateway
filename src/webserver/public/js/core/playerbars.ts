/** What decides whether another player's health and mana bars show over their head. */
export interface BarsView {
  targeted?: boolean;
  combat?: boolean;
  stats?: { health?: number; total_max_health?: number; max_health?: number } | null;
}

/**
 * Another player's bars show while they are targeted, while they are in combat, and while they are hurt.
 * The player's own bars never show here: the HUD has them.
 */
export function showsPlayerBars(player: BarsView, isOwn: boolean): boolean {
  if (isOwn) return false;
  if (player.targeted || player.combat) return true;
  const health = Number(player.stats?.health);
  const max = Number(player.stats?.total_max_health || player.stats?.max_health);
  return Number.isFinite(health) && Number.isFinite(max) && max > 0 && health < max;
}
