// The particles spell effects show on a player, on a creature, or over ground. One that ends stops giving off particles, and
// those already out live on until they have faded.

import { smolders } from "./particlecut.js";
import { particlePool } from "./particlesprites.js";
import { drawSourceParticle, reachOfParticle, updateSourceParticle } from "./sourceparticles.js";
import { facingOf, otherWay, type Facing } from "./facing.js";
import { scaleBody, sizeOf } from "./playersize.js";
import { withoutSpriteView } from "./spriteview.js";

export interface EffectSource {
  position: { x: number; y: number };
  particleArrays: Record<string, any[]>;
  lastEmitTime: Record<string, number>;
  /** Everything to draw: what is live, and what is fading. */
  particles: any[];
  /** The names of those that still give off particles. */
  live: Set<string>;
  /** Where over the ground a particle starts, from the middle; absent on a player or creature. */
  place?: (particle?: any) => { x: number; y: number };
  /** The names of those that are all out at once as they begin. */
  fills?: Set<string>;
  updateParticle: typeof updateSourceParticle;
  /** On a player: who, and the way they face. */
  wornBy?: any;
  /** What a look was last told to show. */
  wanted?: any[] | null;
  /** How much of its particles it gives off, up to 1 (shareCrowd). */
  share?: number;
  facing?: Facing;
  /** The hit each particle was last shown for, those a new hit throws off again, and how long those that wait have waited (ms). */
  hits?: Map<string, number>;
  again?: Set<string>;
  waited?: Record<string, number>;
  /** The way the spell flew that hit last, while that is fresh (radians). */
  toward?: number | null;
}

let most = 8;
/** The most different particles on one target (a game setting). */
export function setEffectParticlesMax(max: unknown): void {
  if (Number.isFinite(Number(max)) && Number(max) >= 0) most = Math.trunc(Number(max));
}

let mostInCrowd = 1200;
/** The most particles all spells and looks on others give off at once (a game setting); 0 for no end. */
export function setCrowdParticlesMax(max: unknown): void {
  if (Number.isFinite(Number(max)) && Number(max) >= 0) mostInCrowd = Math.trunc(Number(max));
}

export const crowdParticlesMax = (): number => mostInCrowd;

/** How many of a particle are out at once when it gives off all it can. */
const outOf = (p: any): number => p.static_light ? 1
  : Math.min(p.amount || 1, ((p.lifetime || 1000) + (p.staggertime || 0) / 2) / ((p.interval || 1) / 60 * 1000));

/** Sets how much each of `others` gives off, so that all of them together stay within the most: a battle of eighty shows every
 *  effect, each thinner. What is on the player themself is never in it. */
export function shareCrowd(others: EffectSource[], max = mostInCrowd): void {
  let all = 0;
  if (max > 0) for (const source of others) for (const p of source.particles) if (source.live.has(p.name)) all += outOf(p);
  const share = all > max && max > 0 ? max / all : 1;
  for (const source of others) source.share = share;
}

/** The same for what lies on the ground, of which only what `sees` tells is near the view gives off any. */
export function shareGround(sources: EffectSource[], sees: (x: number, y: number) => boolean, max = mostInCrowd): void {
  const near = sources.filter(({ position }) => sees(position.x, position.y));
  for (const source of sources) source.share = 0;
  shareCrowd(near, max);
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
    delete source.waited?.[particle.name];
    source.hits?.delete(particle.name);
    return false;
  });
  source.particles = [...fading, ...kept];
}

/** How long what a hit throws off still flies on the way of the spell that brought it (ms). */
const WAY_KEPT = 500;
/** Notes the way a spell flies that is about to hit `host`. */
export function noteWay(host: any, way: number, now = performance.now()): void {
  const noted = (host.hitWay ??= { way, at: now });
  noted.way = way;
  noted.at = now;
}

/** Notes a hit of a particle several effects may show: the latest is the one that counts. */
export function latest(hits: Map<string, number>, name: string, hit: number): void {
  if (hit > (hits.get(name) ?? 0)) hits.set(name, hit);
}

/** What a target's effects show at `now`: its source moved to where it stands, or null when nothing is left of any. `hits`: for
 *  what a hit shows, which hit it was. */
export function effectsOn(host: any, x: number, y: number, wanted: any[], hits: ReadonlyMap<string, number> | null = null): EffectSource | null {
  if (wanted.length === 0 && !host.effectSource) return null;
  const source: EffectSource = (host.effectSource ??= effectSource());
  source.position.x = x;
  source.position.y = y;
  showOn(source, wanted);
  source.toward = host.hitWay && performance.now() - host.hitWay.at < WAY_KEPT ? host.hitWay.way : null;
  if (hits) for (const [name, hit] of hits) {
    const known = (source.hits ??= new Map()).get(name);
    if (known !== undefined && hit <= known) continue;
    if (known !== undefined) (source.again ??= new Set()).add(name);
    source.hits.set(name, hit);
  }
  if (source.particles.length > 0) return source;
  host.effectSource = null;
  return null;
}

/** Particles on a player turn with them and are drawn at their size. */
export function wornOn(source: EffectSource, player: any): EffectSource {
  source.facing = facingOf(player.layeredAnimation?.currentAnimationName, source.facing);
  source.wornBy = player;
  source.updateParticle = updateWorn;
  return source;
}

function updateWorn(particle: Particle, source: EffectSource, context: CanvasRenderingContext2D, deltaTime: number): void {
  if (sizeOf(source.wornBy) === 1) return updateSourceParticle(particle, source, context, deltaTime);
  context.save();
  scaleBody(context, source.wornBy, source.position.x, source.position.y);
  withoutSpriteView(() => updateSourceParticle(particle, source, context, deltaTime));
  context.restore();
}

/** Where a particle with this zIndex is drawn: over the characters, or under them all. */
export const EFFECT_Z = 3;

/** Draws what a source on a character shows once more, for their reflection: what lies under them, or what lies over them. `turned`:
 *  they are seen from the other side. */
export function drawAgain(source: EffectSource, context: CanvasRenderingContext2D, over: boolean, turned: boolean): void {
  context.save();
  if (source.wornBy) scaleBody(context, source.wornBy, source.position.x, source.position.y);
  const facing = source.facing && turned ? otherWay(source.facing) : source.facing;
  // (where they are mirrored to says nothing about whether they are on the screen)
  withoutSpriteView(() => {
    for (const particle of source.particles) if ((particle.zIndex || EFFECT_Z) >= EFFECT_Z === over) drawSourceParticle(particle, source, context, facing);
  });
  context.restore();
}

/** How far to the sides of (x, y), over it and under it what a source shows reaches, no further than `most`. */
export function reachOf(source: EffectSource, x: number, y: number, most: number): { across: number; up: number; down: number } {
  const reach = { across: 0, up: 0, down: 0 }, size = source.wornBy ? sizeOf(source.wornBy) : 1;
  for (const particle of source.particles) {
    const one = reachOfParticle(particle, source, x, y);
    for (const side of ["across", "up", "down"] as const) reach[side] = Math.min(most, Math.max(reach[side], one[side] * size));
  }
  return reach;
}

/**
 * What a player's look shows with them drawn at (x, y): `wanted` while it is seen, faded out once it is `null`. The most
 * particles on one target does not count here, so a look and the spells on its wearer never push each other out.
 */
export function lookOn(player: any, x: number, y: number, wanted: any[] | null): EffectSource | null {
  let source: EffectSource | null = player.lookSource ?? null;
  if (!source && !wanted?.length) return null;
  source ??= player.lookSource = wornOn(effectSource(), player);
  wornOn(source, player);
  source.position.x = x;
  source.position.y = y;
  if (source.wanted !== wanted || source.particles.length !== source.live.size) {
    source.wanted = wanted;
    showOn(source, wanted ?? [], Infinity);
  }
  if (source.particles.length > 0) return source;
  player.lookSource = null;
  return null;
}

/** Takes a look off at once, with all it gave off: it must not show where someone who vanished is. */
export function dropLook(player: any): void {
  if (!player.lookSource) return;
  for (const list of Object.values((player.lookSource as EffectSource).particleArrays)) for (const p of list) particlePool.release(p);
  player.lookSource = null;
}

export interface GroundEffect { key: string; x: number; y: number; /** px^2 it covers */ covers: number; place: (particle?: any) => { x: number; y: number }; particles: any[]; /** Whether it is full of them at once. */ whole?: boolean }

/** The ground one particle's own amount is made for (px^2): a circle of 24 px. Larger ground gives off as many more, to a point. */
const MADE_FOR = Math.PI * 24 * 24;
const DENSEST = 10;
const MOST_OF_ONE = 160;
/** The same for ground that a spell lies on, which is full of them out to its edge. */
const WHOLE_DENSEST = 26, WHOLE_MOST = 260;
const ground = new Map<string, { source: EffectSource; from: any[]; spread: any[] }>();

/** The sources over the ground that is marked now, and over ground that no longer is while what it gave off fades. */
export function effectsOverGround(marked: GroundEffect[]): EffectSource[] {
  const now = new Set<string>();
  for (const { key, x, y, covers, place, particles, whole } of marked) {
    if (particles.length === 0) continue;
    now.add(key);
    let held = ground.get(key);
    if (!held) {
      ground.set(key, held = { source: effectSource(), from: [], spread: [] });
      if (whole) held.source.fills = new Set(particles.map((p) => p.name || ""));
    }
    if (held.from !== particles) {
      const more = Math.min(whole ? WHOLE_DENSEST : DENSEST, Math.max(1, covers / MADE_FOR));
      held.from = particles;
      // (the steady head of a bolt belongs to what flies, not to the ground it comes down on)
      const loose = particles.filter((p) => !smolders(p)), strewn = loose.filter((p) => !p.static_light);
      held.spread = (strewn.length > 0 ? strewn : loose).map((p) => ({ ...p, amount: Math.min(whole ? WHOLE_MOST : MOST_OF_ONE, Math.ceil((p.amount || 1) * more)), interval: (p.interval || 1) / more }));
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
