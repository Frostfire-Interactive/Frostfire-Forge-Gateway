// Which characters show the permanent particles of their class (effects of kind "look"), and which particles those are.

let most = 20;
/** The most other characters whose look is drawn, nearest first (a game setting). */
export function setClassLooksMax(max: unknown): void {
  if (typeof max === "number" && Number.isFinite(max) && max >= 0) most = Math.trunc(max);
}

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

/** The `max` of `players` nearest to `me`. */
export function nearestTo(me: { x: number; y: number }, players: any[], max: number): any[] {
  const far = (p: any) => (p.renderPosition.x - me.x) ** 2 + (p.renderPosition.y - me.y) ** 2;
  return players.map((p) => ({ p, d: far(p) })).sort((a, b) => a.d - b.d).slice(0, max).map(({ p }) => p);
}

/** How long a choice of the nearest stands, in ms. */
const CHOICE_MS = 500;
let chosen = new Set<string>();
let chosenAt = -Infinity;

/** Those of `players` whose look is drawn now. They are only sorted when there are too many, and then twice a second. */
export function showingLooks(players: any[], me: any, now: number, max = most): Set<string> {
  const wearers = players.filter((p) => p !== me && lookParticles(p.activeEffects).length > 0 && !hidesLook(p));
  let shown: Set<string>;
  if (wearers.length <= max) {
    chosenAt = -Infinity;
    shown = new Set(wearers.map((p) => String(p.id)));
  } else {
    if (now - chosenAt >= CHOICE_MS) {
      chosen = new Set(nearestTo(me?.renderPosition ?? { x: 0, y: 0 }, wearers, max).map((p) => String(p.id)));
      chosenAt = now;
    }
    shown = new Set(chosen);
  }
  if (me && lookParticles(me.activeEffects).length > 0 && !hidesLook(me)) shown.add(String(me.id));
  return shown;
}
