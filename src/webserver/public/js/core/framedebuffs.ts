/** One debuff icon under the target frame. */
export interface FrameDebuff {
  /** The effect's id: one icon per effect, kept between frames. */
  id: string;
  /** The spell it comes from. */
  spell: string;
  icon: string;
  stacks: number;
  /** Whole seconds left, rounded up; Infinity for a permanent one. */
  seconds: number;
  /** The effect as the server sent it, for the hover tooltip. */
  effect: any;
}

/** Most debuff icons the target frame shows. */
export const MAX_FRAME_DEBUFFS = 10;

/**
 * The debuffs a player's target frame shows, from the player's active effects: running, not visual only,
 * the ones running out soonest first.
 */
export function frameDebuffs(effects: unknown, now: number, iconOf: (effect: any) => string): FrameDebuff[] {
  if (!Array.isArray(effects)) return [];
  return effects
    .filter((e: any) => e && e.isDebuff === true && !e.isVisual && Number(e.endTime) > now)
    // (two that never end, permanent ones, are equal)
    .sort((a: any, b: any) => Number(a.endTime) - Number(b.endTime) || 0)
    .slice(0, MAX_FRAME_DEBUFFS)
    .map((e: any) => ({
      id: String(e.id ?? e.spell ?? ""),
      spell: String(e.spell ?? ""),
      icon: iconOf(e),
      stacks: Math.max(1, Number(e.stacks) || 1),
      seconds: Math.ceil((Number(e.endTime) - now) / 1000),
      effect: e,
    }));
}
