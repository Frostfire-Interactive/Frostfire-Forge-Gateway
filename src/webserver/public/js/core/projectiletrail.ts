// What a spell in flight leaves behind it: particles that stay where they were given off and fade there.
import { crowdParticlesMax } from "./effectparticles.js";
import { isGlowing } from "./glowqueue.js";
import { seenAt, setOff, slow } from "./particlemotion.js";
import { CUT_WAYS } from "./particlecut.js";
import { startWithin } from "./particlespread.js";
import { drawParticle, particlePool, particleSprites } from "./particlesprites.js";

/** A spell in flight, as far as its trail needs it. */
export interface Flight {
  /** Whose spell it is. */
  from?: unknown;
  startX: number; startY: number; currentX: number; currentY: number;
  particles?: any[];
  particleArrays?: Record<string, any[]>;
  /** Whether it is where it was going: only what it left is still there. */
  arrived?: boolean;
  /** The way back along its flight, in radians. */
  behind?: number | null;
  /** How much of its trail it leaves, up to 1 (shareTrails). */
  share?: number;
  /** Where its last particles were given off, and the time and parts of particles that are due. */
  leftAt?: { x: number; y: number; due: number; parts: Record<string, number>; /** how far it has flown, and how many of its winding strands it left */ flown?: number; strand?: number };
}

/** How many are left in a 60th of a second: its amount in every `interval` of them. */
const perStep = (particle: any): number => Math.max(Number(particle.amount) || 1, 1) / Math.max(Number(particle.interval) || 1, 1);
/** px a spell flies while its winding trail goes over and back once. */
const WINDS = 64;

/** Sets how much of a trail each spell of others leaves, so that all of them together stay within the most: what is on characters
 *  has the same end (effectparticles.ts). The player's own always leave all of it. */
export function shareTrails(flights: Flight[], own: unknown, max = crowdParticlesMax()): void {
  let all = 0;
  // (an amount is what is left in a 60th of a second)
  for (const flight of flights) if (flight.from !== own) for (const p of flight.particles ?? []) if (!p.static_light) all += perStep(p) * 60 * (Number(p.lifetime) || 1000) / 1000;
  const share = max > 0 && all > max ? max / all : 1;
  for (const flight of flights) flight.share = flight.from === own ? 1 : share;
}

/** Gives off what is due of a trail since the last frame, along the way flown since then: nothing while it is out of sight. */
export function leaveTrail(flight: Flight, seconds: number, seen = true): void {
  // Each particle's amount is what it leaves in a 60th of a second, at any frame rate. It arrives with one more.
  const left = (flight.leftAt ??= { x: flight.startX, y: flight.startY, due: 1, parts: {} }), arrays = (flight.particleArrays ??= {});
  const due = left.due + seconds * 60, steps = Math.floor(due);
  left.due = due - steps;
  if (steps <= 0) return;
  if (!seen) { left.x = flight.currentX; left.y = flight.currentY; return; }
  const dx = flight.currentX - left.x, dy = flight.currentY - left.y;
  // (what points, points back along the way it came)
  const behind = dx || dy ? Math.atan2(-dy, -dx) : flight.behind ?? null;
  flight.behind = behind;
  const flown = left.flown ?? 0, went = Math.hypot(dx, dy);
  left.flown = flown + went;
  for (const particle of flight.particles ?? []) {
    if (particle.static_light) continue;
    const name = particle.name || "", each = perStep(particle), list = (arrays[name] ??= []);
    const wanted = each * steps * (flight.share ?? 1) + (left.parts[name] ?? 0), amount = Math.floor(wanted + 1e-6);
    left.parts[name] = Math.max(0, wanted - amount);
    const life = Number(particle.lifetime) || 1000, stagger = Math.max(Number(particle.staggertime) || 0, 0);
    for (let a = 0; a < amount; a++) {
      const along = amount > 1 ? a / (amount - 1) : 0.5, p = particlePool.acquire(), start = startWithin(particle, list.at(-1));
      p.currentLife = p.lifetime = life + stagger * (a % Math.max(1, each));
      p.angle = start.angle;
      setOff(particle, p, start, behind);
      p.worldX = left.x + dx * along + start.x;
      p.worldY = left.y + dy * along + start.y;
      const weave = Number(particle.weave) || 0;
      if (weave > 0 && behind !== null) {
        const strand = (left.strand = ((left.strand ?? 0) + 1) % 2) ? 1 : -1, off = Math.sin(((flown + went * along) / WINDS) * Math.PI * 2) * weave * strand;
        p.worldX -= Math.sin(behind) * off;
        p.worldY += Math.cos(behind) * off;
      }
      list.push(p);
    }
  }
  left.x = flight.currentX;
  left.y = flight.currentY;
}

/** What steadily shines on a spell in flight: its head, exactly where it is in every frame. */
const HEAD = { velocity: { x: 0, y: 0 }, way: 0, big: 1, turn: 0, spin: 0, held: null as number | null, lifetime: 1, currentLife: 1 };
/** ms each cut of a head shows, so that it seethes. */
const HEAD_STAYS = 60;

function drawHead(flight: Flight, particle: any, context: CanvasRenderingContext2D): void {
  const now = performance.now(), beat = Math.floor(now / HEAD_STAYS), sprite = particleSprites(particle)(HEAD), alpha = Number(particle.opacity) || 1;
  HEAD.way = beat % CUT_WAYS;
  HEAD.big = 1 - (Number(particle.vary) || 0) * 0.25 * (beat % 2);
  HEAD.turn = (now / 1000) * (Number(particle.spin) || 0) * (Math.PI / 180);
  HEAD.held = flight.behind ?? null;
  context.save();
  context.globalCompositeOperation = sprite.blend;
  context.globalAlpha = alpha;
  drawParticle(context, particle, HEAD, particleSprites(particle)(HEAD), flight.currentX, flight.currentY, (Number(particle.glow_intensity) || 0) > 0 && isGlowing() ? context.getTransform() : null, alpha);
  context.restore();
}

/** Moves and draws what is left of a trail, and the head of what still flies. */
export function drawTrail(flight: Flight, context: CanvasRenderingContext2D, seconds: number): void {
  for (const particle of flight.particles ?? []) {
    if (particle.static_light) {
      if (!flight.arrived) drawHead(flight, particle, context);
      continue;
    }
    const list = flight.particleArrays?.[particle.name || ""];
    if (!list?.length) continue;
    const gravityX = Number(particle.gravity?.x || 0) * seconds, gravityY = Number(particle.gravity?.y || 0) * seconds;
    let left = 0;
    for (const p of list) {
      p.currentLife -= seconds * 1000;
      if (p.currentLife <= 0) { particlePool.release(p); continue; }
      // (neither the wind nor the time of day moves them)
      p.velocity.x += gravityX;
      p.velocity.y += gravityY;
      slow(particle, p, seconds);
      p.worldX += p.velocity.x * seconds;
      p.worldY += p.velocity.y * seconds;
      list[left++] = p;
    }
    list.length = left;
    if (!left) continue;

    const opacity = Number(particle.opacity) || 1, spriteOf = particleSprites(particle);
    // glowing: queued for the light layer to draw again above the ambience (glowqueue.ts) with the transform they were drawn with
    const glow = (Number(particle.glow_intensity) || 0) > 0 && isGlowing() ? context.getTransform() : null;
    context.save();
    context.globalCompositeOperation = spriteOf().blend; // the dot adds its light (Blend Light); Blend Normal and an image are laid over
    context.shadowColor = "transparent";
    context.shadowBlur = 0;
    for (let i = left - 1; i >= 0; i--) {
      const p = list[i], alpha = seenAt(particle, p) * opacity;
      if (alpha <= 0.003) continue;
      context.globalAlpha = alpha;
      drawParticle(context, particle, p, spriteOf(p), p.worldX, p.worldY, glow, alpha);
    }
    context.restore();
  }
}
