import { drawParticle, drawSprite, particlePool, particleSprites } from "./particlesprites.js";
import { flickerAt, hoverAt, swayOf } from "./particlelife.js";
import { fliesFree, seenAt, setOff, slow } from "./particlemotion.js";
import { isGlowing, queueSprite } from "./glowqueue.js";
import { carryByWind, resetWind } from "./particlewind.ts";
import { windGust } from "./windgust.ts";
import { liveWind } from "./liveweather.ts";
import { spotFor, type Facing } from "./facing.ts";
import { startWithin } from "./particlespread.ts";

/** Gives off, moves and draws what a source shows of one particle. */

export function updateSourceParticle(particle: Particle, entity: any, context: CanvasRenderingContext2D, deltaTime: number): void {

      const arrays = (entity.particleArrays ??= {}), emitted = (entity.lastEmitTime ??= {}), name = particle.name || '';
      const particles: any[] = (arrays[name] ??= []);
      const clampedDelta = Math.min(deltaTime, 0.01667);

      // One that turns with a character is kept from its spot for the way they face, so what is out turns with them too.
      const spot = spotFor(particle, entity.facing);
      const base = spot === undefined ? particle.localposition : null;

      // Static light: one steady picture where the particle is, for as long as what shows it lasts
      if (particle.static_light) {
        for (const p of particles) particlePool.release(p);
        particles.length = 0;
        drawSourceParticle(particle, entity, context);
        return;
      }
      // (in a crowd each gives off a share: effectparticles.ts)
      const share = entity.share ?? 1;
      const emitInterval = (particle.interval || 1) / 60 * 1000 / share; // Frame-rate independent: convert 60 FPS frame interval to milliseconds
      const amount = Math.ceil((particle.amount || 1) * share);
      // What bursts leaves all at once as it begins, rather than one after another, and again with each new hit.
      const thrown = !!Number(particle.burst);
      if (entity.again?.delete(name) && thrown) {
        delete emitted[name];
        if (entity.waited) entity.waited[name] = 0;
      }
      const starts = emitted[name] === undefined, bursts = starts && thrown ? amount * emitInterval : 0;
      let waits = false;
      if (starts && Number(particle.delay) > 0) {
        const waited = (entity.waited ??= {});
        waits = (waited[name] = (waited[name] ?? 0) + clampedDelta * 1000) < Number(particle.delay);
      }
      // (what the hit before threw off is still out)
      const most = bursts > 0 ? Math.min(particles.length + amount, amount * 2) : amount;
      let since = (emitted[name] ?? bursts) + clampedDelta * 1000;

      // An effect that ended gives off no more: what is out fades (effectparticles.ts).
      const emits = !waits && (!entity.live || entity.live.has(name));
      // Ground that a spell lies on is full from its first moment, with particles of every age.
      const whole = emits && entity.fills?.delete(name) ? Math.min(amount, Math.ceil((particle.lifetime || 1000) / emitInterval)) : 0;
      while (particles.length < whole || (emits && since >= emitInterval && particles.length < most)) {
        const randomLifetimeExtension = Math.random() * (particle.staggertime || 0);
        const baseLifetime = particle.lifetime || 1000;
        // Reuse pooled particle object
        const newParticle = particlePool.acquire();
        newParticle.size = particle.size || 5;
        newParticle.color = particle.color || 'white';
        newParticle.opacity = particle.opacity || 1;
        newParticle.visible = true;
        newParticle.lifetime = baseLifetime + randomLifetimeExtension;
        newParticle.currentLife = baseLifetime + randomLifetimeExtension;
        newParticle.zIndex = particle.zIndex || 0;
        const start = startWithin(particle, particles[particles.length - 1]);
        newParticle.angle = start.angle;
        newParticle.localposition.x = Number(base?.x || 0) + start.x;
        newParticle.localposition.y = Number(base?.y || 0) + start.y;
        if (entity.place) {
          const at = entity.place(particle);
          newParticle.localposition.x = at.x;
          newParticle.localposition.y = at.y;
        }
        setOff(particle, newParticle, start, null, Math.random, entity.toward ?? null);
        // it catches the wind once out (particlewind.ts), rather than leaving with it
        resetWind(newParticle);

        if (particles.length < whole) {
          const age = Math.random() * newParticle.lifetime;
          newParticle.currentLife -= age;
          newParticle.localposition.x += newParticle.velocity.x * age / 1000;
          newParticle.localposition.y += newParticle.velocity.y * age / 1000;
          since += emitInterval;
        }
        particles.push(newParticle);
        since -= emitInterval;
      }
      if (!waits) emitted[name] = since;

      if (particles.length === 0) {
        context.globalAlpha = 1;
        return;
      }

      // Only apply wind if particle is affected by weather
      let windSpeed = 0;
      let windDirection = null;
      const seconds = performance.now() / 1000;
      let gust = 0;
      if (particle.affected_by_weather) {
        // the wind blowing on the map now, not the weather the server copied into the particle when it started
        const wind = liveWind();
        windSpeed = wind.mph;
        windDirection = wind.direction;
        // the wind's gusts, on the slow uneven curve the wind streaks and wind sound follow
        if (windSpeed > 0) gust = windGust(seconds);
      }

      const gravX = particle.gravity?.x || 0;
      const gravY = particle.gravity?.y || 0;

      // Velocity caps based on base particle velocity, wind can push beyond this
      const free = fliesFree(particle);
      const maxVelX = free ? Infinity : Math.abs(particle.velocity?.x || 0) || 1;
      const maxVelY = free ? Infinity : Math.abs(particle.velocity?.y || 0) || 1;

      const took = clampedDelta * 1000, around = (Number(particle.orbit) || 0) * (Math.PI / 180) * clampedDelta;
      const halfX = (Number(particle.spread?.x) || 0) / 2, halfY = (Number(particle.spread?.y) || 0) / 2;
      let left = 0;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.currentLife -= took;
        if (p.currentLife <= 0) {
          particlePool.release(p);
          continue;
        }
        particles[left++] = p;

        // Its own speed, held to the emitted one (the wind carries it on top, below)
        const vx = Math.max(-maxVelX, Math.min(maxVelX, p.velocity.x + gravX * clampedDelta));
        const vy = Math.max(-maxVelY, Math.min(maxVelY, p.velocity.y + gravY * clampedDelta));
        p.velocity.x = vx;
        p.velocity.y = vy;
        if (free) slow(particle, p, clampedDelta);
        p.localposition.x += vx * clampedDelta;
        p.localposition.y += vy * clampedDelta;
        if (around !== 0 && p.angle !== undefined) {
          // (on around the ring it started on)
          const next = p.angle + around;
          p.localposition.x += (Math.cos(next) - Math.cos(p.angle)) * halfX;
          p.localposition.y += (Math.sin(next) - Math.sin(p.angle)) * halfY;
          p.angle = next;
        }
        if (windSpeed > 0) carryByWind(p, windSpeed, windDirection, gust, clampedDelta, seconds);
      }
      particles.length = left;
      drawSourceParticle(particle, entity, context);
}

/** Draws what is out of one particle of a source, as it is now. `facing`: the way its wearer is seen, when it is not the way they
 *  face (their reflection, reflection.ts). */
export function drawSourceParticle(particle: Particle, entity: any, context: CanvasRenderingContext2D, facing: Facing | undefined = entity.facing): void {
      const spot = spotFor(particle, facing);
      if (spot === null) return; // not seen from this side: it lives on, for when they turn back
      const seconds = performance.now() / 1000, glows = (particle.glow_intensity || 0) > 0 && isGlowing();
      const lean = particle.flicker ? flickerAt(Number(entity.id) || 0, seconds, particle.flicker) : null;

      if (particle.static_light) {
        if (entity.live && !entity.live.has(particle.name || '')) return;
        const sprite = particleSprites(particle)(), base = spot ?? particle.localposition;
        const x = entity.position.x + Number(base?.x ?? 0), y = entity.position.y + Number(base?.y ?? 0) + hoverAt(particle, seconds);
        const shine = (particle.opacity ?? 1) * (lean?.level ?? 1);
        context.globalCompositeOperation = sprite.blend;
        context.globalAlpha = shine;
        if (shine > 0.003) drawSprite(context, sprite, x, y);
        if (glows) queueSprite(context.getTransform(), sprite, x, y, shine);
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = 1;
        return;
      }

      const particles = entity.particleArrays?.[particle.name || ''];
      if (!particles?.length) return;
      // Clear any stray shadow state from earlier draws so it can't re-blur the sprite.
      context.shadowColor = 'transparent';
      context.shadowBlur = 0;

      const spriteOf = particleSprites(particle), hover = hoverAt(particle, seconds);
      context.globalCompositeOperation = spriteOf().blend; // a Normal blend or an image is laid over what is behind, not added as light
      // glowing: queued for the light layer to draw again above the ambience (glowqueue.ts) with the transform they were drawn with
      let glowMatrix: DOMMatrix | null = null;

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        let alpha = seenAt(particle, p) * particle.opacity;

        if (lean) alpha *= lean.level;
        context.globalAlpha = alpha;

        const cx = entity.position.x + (spot?.x ?? 0) + p.localposition.x + swayOf(lean, particle.size || 5, p.lifetime, p.currentLife);
        const cy = entity.position.y + (spot?.y ?? 0) + p.localposition.y + hover;
        if (alpha > 0.003) drawParticle(context, particle, p, spriteOf(p), cx, cy, glows ? glowMatrix ??= context.getTransform() : null, alpha);
      }

      // Reset blend mode
      context.globalCompositeOperation = 'source-over';

      context.globalAlpha = 1;
}

/** How far to each side of (x, y) what is out of one particle of a source reaches, at most; 0 when nothing is. */
export function reachOfParticle(particle: Particle, entity: any, x: number, y: number): { across: number; up: number; down: number } {
  const reach = { across: 0, up: 0, down: 0 }, spot = spotFor(particle, entity.facing);
  const out = particle.static_light ? [{ localposition: spot ? { x: 0, y: 0 } : particle.localposition }] : entity.particleArrays?.[particle.name || ''] ?? [];
  if (spot === null || !out.length) return reach;
  const half = particleSprites(particle)().half + Math.abs(hoverAt(particle, performance.now() / 1000));
  for (const p of out) {
    const px = entity.position.x + (spot?.x ?? 0) + Number(p.localposition?.x ?? 0) - x, py = entity.position.y + (spot?.y ?? 0) + Number(p.localposition?.y ?? 0) - y;
    reach.across = Math.max(reach.across, Math.abs(px) + half);
    reach.up = Math.max(reach.up, half - py);
    reach.down = Math.max(reach.down, half + py);
  }
  return reach;
}
