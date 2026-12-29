// Which characters show the permanent particles of their class (effects of kind "look"), and which particles those are.

export const isLook = (effect: any): boolean => effect?.kind === "look";

const NONE: any[] = [];
// (an EFFECTS packet replaces the whole list, so what one holds never changes)
const known = new WeakMap<object, any[]>();

/** The particles of a character's looks. The same array as long as their effects are the same. */
export function lookParticles(effects: unknown): any[] {
  if (!Array.isArray(effects) || effects.length === 0) return NONE;
  let particles = known.get(effects);
  if (!particles) {
    particles = effects.filter((e) => isLook(e) && Array.isArray(e.particles)).flatMap((e) => e.particles);
    known.set(effects, particles);
  }
  return particles;
}

/** A look would give away someone hidden, and does not go with a corpse or a ghost. */
export const hidesLook = (player: any): boolean => !!(player.isVanished || player.isStealth || player.isDead || player.isGhost);

/** Those of `players` whose look is drawn. */
export const showingLooks = (players: any[]): Set<string> =>
  new Set(players.filter((p) => lookParticles(p.activeEffects).length > 0 && !hidesLook(p)).map((p) => String(p.id)));
