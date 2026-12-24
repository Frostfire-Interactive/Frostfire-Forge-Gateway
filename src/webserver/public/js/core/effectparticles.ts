// The particles spell effects show on a player, on a creature, or over ground. One that ends stops giving off particles, and
// those already out live on until they have faded.

import { particlePool } from "./particlesprites.js";
import { updateSourceParticle } from "./sourceparticles.js";

export interface EffectSource {
  position: { x: number; y: number };
  particleArrays: Record<string, any[]>;
  lastEmitTime: Record<string, number>;
  /** Everything to draw: what is live, and what is fading. */
  particles: any[];
  /** The names of those that still give off particles. */
  live: Set<string>;
  /** Where over the ground a particle starts, from the middle; absent on a player or creature. */
  place?: () => { x: number; y: number };
  updateParticle: typeof updateSourceParticle;
}

let most = 8;
/** The most different particles on one target (a game setting). */
export function setEffectParticlesMax(max: unknown): void {
  if (Number.isFinite(Number(max)) && Number(max) >= 0) most = Math.trunc(Number(max));
}

export const effectSource = (place?: EffectSource["place"]): EffectSource => ({
  position: { x: 0, y: 0 }, particleArrays: {}, lastEmitTime: {}, particles: [], live: new Set(), place, updateParticle: updateSourceParticle,
});

/** Sets what a source shows now, the newest last. Two effects with the same particle show it once. */
export function showOn(source: EffectSource, wanted: any[], max = most): void {
  const live = new Map<string, any>();
  for (const particle of wanted) if (particle?.name) { live.delete(particle.name); live.set(particle.name, particle); }
  const kept = max > 0 ? [...live.values()].slice(-max) : [];
  source.live = new Set(kept.map((particle) => particle.name));
  const fading = source.particles.filter((particle) => {
    if (source.live.has(particle.name)) return false;
    if (source.particleArrays[particle.name]?.length) return true;
    delete source.particleArrays[particle.name];
    delete source.lastEmitTime[particle.name];
    return false;
  });
  source.particles = [...fading, ...kept];
}

/** What a target's effects show at `now`: its source moved to where it stands, or null when nothing is left of any. */
export function effectsOn(host: any, x: number, y: number, wanted: any[]): EffectSource | null {
  if (wanted.length === 0 && !host.effectSource) return null;
  const source: EffectSource = (host.effectSource ??= effectSource());
  source.position.x = x;
  source.position.y = y;
  showOn(source, wanted);
  if (source.particles.length > 0) return source;
  host.effectSource = null;
  return null;
}

export interface GroundEffect { key: string; x: number; y: number; /** px^2 it covers */ covers: number; place: () => { x: number; y: number }; particles: any[] }

/** The ground one particle's own amount is made for (px^2): a circle of 24 px. Larger ground gives off as many more, to a point. */
const MADE_FOR = Math.PI * 24 * 24;
const DENSEST = 10;
const MOST_OF_ONE = 160;
const ground = new Map<string, { source: EffectSource; from: any[]; spread: any[] }>();

/** The sources over the ground that is marked now, and over ground that no longer is while what it gave off fades. */
export function effectsOverGround(marked: GroundEffect[]): EffectSource[] {
  const now = new Set<string>();
  for (const { key, x, y, covers, place, particles } of marked) {
    if (particles.length === 0) continue;
    now.add(key);
    let held = ground.get(key);
    if (!held) ground.set(key, held = { source: effectSource(), from: [], spread: [] });
    if (held.from !== particles) {
      const more = Math.min(DENSEST, Math.max(1, covers / MADE_FOR));
      held.from = particles;
      held.spread = particles.map((p) => ({ ...p, amount: Math.min(MOST_OF_ONE, Math.ceil((p.amount || 1) * more)), interval: (p.interval || 1) / more }));
    }
    held.source.position.x = x;
    held.source.position.y = y;
    held.source.place = place;
    showOn(held.source, held.spread, Infinity);
  }
  const out: EffectSource[] = [];
  for (const [key, { source }] of ground) {
    if (!now.has(key)) showOn(source, []);
    if (source.particles.length > 0) out.push(source);
    else ground.delete(key);
  }
  return out;
}

/** Drops all of it at once: the map changed. */
export function clearGroundEffects(): void {
  for (const { source } of ground.values()) for (const list of Object.values(source.particleArrays)) for (const p of list) particlePool.release(p);
  ground.clear();
}
