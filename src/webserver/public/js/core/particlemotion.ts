/** How a particle sets off, flies and turns, whatever shows it: a character, the ground, a spell in flight, an NPC, or the editor's
 *  preview. */
import { shownAt } from "./particlelife.js";
import { CUT_CORE, CUT_FADE_OUT, CUT_WAYS, isCut, pointsAlong, standsUp } from "./particlecut.js";

/** What of a particle's settings says how it moves. */
export interface Moves {
  velocity?: { x: number; y: number } | null;
  /** px a second it sets off with away from the middle, on top of its velocity; less than 0 = toward it, 0 = none. */
  burst?: unknown;
  /** How quickly the air stops it: the share of its speed that goes in a second is 1 - 1 / e^drag. */
  drag?: unknown;
  /** Degrees a second it tumbles, either way. */
  spin?: unknown;
  /** How much smaller some are than others, 0 to 1. */
  vary?: unknown;
  shape?: unknown;
  /** How much what bursts out of a hit flies on the way the spell came, 0 to 1. */
  aim?: unknown;
}

/** What a particle that is out keeps for it. */
export interface Moving { velocity: { x: number; y: number }; way?: number; big?: number; turn?: number; spin?: number; speed?: number; held?: number | null }

const real = (value: unknown): number => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };

/** The same for what may also be less than 0. */
const signed = (value: unknown): number => { const n = Number(value); return Number.isFinite(n) ? n : 0; };

/** The settings a particle has where nothing is said about them. */
export const movesOf = (p: any): Record<"burst" | "drag" | "spin" | "vary" | "core" | "aim" | "orbit" | "weave" | "delay", number> => ({
  burst: signed(p?.burst), drag: real(p?.drag), spin: real(p?.spin), vary: Math.min(1, real(p?.vary)),
  aim: Math.min(1, real(p?.aim)), orbit: signed(p?.orbit), weave: real(p?.weave), delay: real(p?.delay),
  core: p?.core === null || p?.core === undefined || !Number.isFinite(Number(p.core)) ? CUT_CORE : Math.min(1, Math.max(0, Number(p.core))),
});

/** Whether it flies freely, not held to the speed it is given off with. */
export const fliesFree = (particle: Moves): boolean => signed(particle.burst) !== 0 || real(particle.drag) > 0;

/** What flies from a hit leaves within this much of the way the spell came, to either side, when all of it is aimed (radians). */
const CONE = 0.87;
/** `angle`, turned toward `toward` by a share of the way, `aim`. */
function aimed(angle: number, toward: number, aim: number): number {
  const off = Math.atan2(Math.sin(angle - toward), Math.cos(angle - toward));
  return toward + off * (1 - aim * (1 - CONE / Math.PI));
}

/** Sends a particle off from `start` (from the middle of what gives it off). `behind`: the way back along a spell's flight, which
 *  what it leaves points if it has no way of its own. `toward`: the way the spell flew that hit what gives it off. */
export function setOff(particle: Moves, p: Moving, start: { x: number; y: number }, behind: number | null = null, random: () => number = Math.random, toward: number | null = null): void {
  const burst = signed(particle.burst), aim = Math.min(1, real(particle.aim)), spin = real(particle.spin), vary = Math.min(1, real(particle.vary));
  p.velocity.x = Number(particle.velocity?.x) || 0;
  p.velocity.y = Number(particle.velocity?.y) || 0;
  if (burst !== 0) {
    // outward from where it starts (or inward), or any way from the very middle
    const out = Math.hypot(start.x, start.y) > 2 ? Math.atan2(start.y, start.x) + (random() - 0.5) * 0.9 : random() * Math.PI * 2, angle = toward === null || aim === 0 || burst < 0 ? out : aimed(out, toward, aim);
    // (what is drawn in arrives together)
    const speed = burst < 0 ? burst * (0.85 + 0.15 * random()) : burst * (0.35 + 0.65 * random());
    p.velocity.x += Math.cos(angle) * speed;
    p.velocity.y += Math.sin(angle) * speed;
  }
  p.way = Math.min(CUT_WAYS - 1, Math.floor(random() * CUT_WAYS));
  p.big = vary > 0 ? 1 - vary * random() : 1;
  p.turn = random() * Math.PI * 2;
  p.spin = spin > 0 ? spin * (Math.PI / 180) * (0.4 + 0.6 * random()) * (random() < 0.5 ? -1 : 1) : 0;
  p.speed = Math.hypot(p.velocity.x, p.velocity.y);
  p.held = burst !== 0 ? null : behind;
}

/** Slows it as the air does. */
export function slow(particle: Moves, p: Moving, seconds: number): void {
  const drag = real(particle.drag);
  if (drag === 0) return;
  const kept = Math.exp(-drag * seconds);
  p.velocity.x *= kept;
  p.velocity.y *= kept;
}

/** The way it lies, in radians: along its way when its shape points, else as it fell and tumbles on. */
export function turnOf(particle: Moves, p: Moving & { lifetime: number; currentLife: number }): number {
  if (!isCut(particle.shape) || standsUp(particle.shape)) return 0;
  if (!pointsAlong(particle.shape)) return (p.turn ?? 0) + (p.spin ?? 0) * ((p.lifetime - p.currentLife) / 1000);
  // (a flame streams back from a spell in flight, all else flies on with it)
  if (p.held !== null && p.held !== undefined) return particle.shape === "flame" ? p.held : p.held + Math.PI;
  const { x, y } = p.velocity;
  return Math.abs(x) + Math.abs(y) > 0.5 ? Math.atan2(y, x) : -Math.PI / 2;
}

/** How long a streak is now, as a share of its length: it shortens as it slows. */
export function stretchOf(particle: Moves, p: Moving): number {
  if (particle.shape !== "spark" || !p.speed || (p.held !== null && p.held !== undefined)) return 1;
  return 0.4 + 0.6 * Math.min(1, Math.hypot(p.velocity.x, p.velocity.y) / p.speed);
}

/** How much of a particle shows: one cut to a shape is eaten away as it ends, so it stays solid until the last. */
export const seenAt = (particle: { shape?: unknown; fade_in?: unknown }, p: { lifetime: number; currentLife: number }): number =>
  shownAt(p.lifetime, p.currentLife, particle.fade_in, isCut(particle.shape) ? CUT_FADE_OUT : undefined);
