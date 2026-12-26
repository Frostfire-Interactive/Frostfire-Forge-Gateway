import { drawSprite, particlePool, particleSprites } from "./particlesprites.js";
import { flickerAt, hoverAt, shownAt, swayOf } from "./particlelife.js";
import { queueSprite } from "./glowqueue.js";
import { applyWindVelocity } from "./windphysics.ts";
import { carryByWind, resetWind } from "./particlewind.ts";
import { windGust } from "./windgust.ts";
import { liveWind } from "./liveweather.ts";
import { spotFor, type Facing } from "./facing.ts";
import { startWithin } from "./particlespread.ts";

/** Gives off, moves and draws what a source shows of one particle. */
export function updateSourceParticle(particle: Particle, entity: any, context: CanvasRenderingContext2D, deltaTime: number): void {

      if (!entity.particleArrays) {
        entity.particleArrays = {};
        entity.lastEmitTime = {};
      }

      const emitInterval = (particle.interval || 1) / 60 * 1000; // Frame-rate independent: convert 60 FPS frame interval to milliseconds

      const clampedDelta = Math.min(deltaTime, 0.01667);

      if (entity.lastEmitTime[particle.name || ''] === undefined) {
        entity.lastEmitTime[particle.name || ''] = 0;
      }

      if (!entity.particleArrays[particle.name || '']) {
        entity.particleArrays[particle.name || ''] = [];
      }

      // One that turns with a character is kept from its spot for the way they face, so what is out turns with them too.
      const spot = spotFor(particle, entity.facing);
      const base = spot === undefined ? particle.localposition : null;

      const particleArray = entity.particleArrays[particle.name || ''];

      // Static light: one steady picture where the particle is, for as long as what shows it lasts
      if (particle.static_light) {
        for (const p of particleArray) particlePool.release(p);
        particleArray.length = 0;
        drawSourceParticle(particle, entity, context);
        return;
      }
      entity.lastEmitTime[particle.name || ''] += clampedDelta * 1000;

      // An effect that ended gives off no more: what is out fades (effectparticles.ts).
      const emits = !entity.live || entity.live.has(particle.name || '');
      while (emits && entity.lastEmitTime[particle.name || ''] >= emitInterval && particleArray.length < (particle.amount || 1)) {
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
        newParticle.gravity = particle.gravity ? { ...particle.gravity } : { x: 0, y: 0 };
        newParticle.weather = typeof particle.weather === 'object' ? { ...particle.weather } : 'none';
        const start = startWithin(particle, particleArray[particleArray.length - 1]);
        newParticle.angle = start.angle;
        newParticle.localposition.x = Number(base?.x || 0) + start.x;
        newParticle.localposition.y = Number(base?.y || 0) + start.y;
        if (entity.place) {
          const at = entity.place();
          newParticle.localposition.x = at.x;
          newParticle.localposition.y = at.y;
        }
        newParticle.velocity.x = Number(particle.velocity?.x || 0);
        newParticle.velocity.y = Number(particle.velocity?.y || 0);
        // it catches the wind once out (particlewind.ts), rather than leaving with it
        resetWind(newParticle);

        particleArray.push(newParticle);
        entity.lastEmitTime[particle.name || ''] -= emitInterval;
      }

      const particles = entity.particleArrays[particle.name || ''];
      if (particles.length === 0) {
        context.globalAlpha = 1;
        return;
      }

      // Only apply wind if particle is affected by weather
      let windSpeed = 0;
      let windDirection = null;
      // the wind's gusts, on the slow uneven curve the wind streaks and wind sound follow
      const seconds = performance.now() / 1000;
      const gust = windGust(seconds);
      if (particle.affected_by_weather) {
        // the wind blowing on the map now, not the weather the server copied into the particle when it started
        const wind = liveWind();
        windSpeed = wind.mph;
        windDirection = wind.direction;
      }

      const gravX = particle.gravity?.x || 0;
      const gravY = particle.gravity?.y || 0;

      // Velocity caps based on base particle velocity, wind can push beyond this
      const maxVelX = Math.abs(particle.velocity?.x || 0) || 1;
      const maxVelY = Math.abs(particle.velocity?.y || 0) || 1;

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.currentLife -= clampedDelta * 1000;

        if (p.currentLife <= 0) {
          particles.splice(i, 1);
          particlePool.release(p);
          continue;
        }

        // Update physics - apply forces and velocity
        const physDelta = clampedDelta;

        // Apply gravity
        p.velocity.y += gravY * physDelta;
        p.velocity.x += gravX * physDelta;

        // Its own speed, held to the emitted one (the wind carries it on top, below)
        const newVelocity = applyWindVelocity(
          p.velocity.x,
          p.velocity.y,
          0,
          null,
          maxVelX,
          maxVelY
        );
        p.velocity.x = newVelocity.vx;
        p.velocity.y = newVelocity.vy;

        // Always apply velocity to position
        p.localposition.x += p.velocity.x * physDelta;
        p.localposition.y += p.velocity.y * physDelta;
        if (windSpeed > 0) carryByWind(p, windSpeed, windDirection, gust, physDelta, seconds);
      }
      drawSourceParticle(particle, entity, context);
}

/** Draws what is out of one particle of a source, as it is now. `facing`: the way its wearer is seen, when it is not the way they
 *  face (their reflection, reflection.ts). */
export function drawSourceParticle(particle: Particle, entity: any, context: CanvasRenderingContext2D, facing: Facing | undefined = entity.facing): void {
      const spot = spotFor(particle, facing);
      if (spot === null) return; // not seen from this side: it lives on, for when they turn back
      const seconds = performance.now() / 1000, glows = (particle.glow_intensity || 0) > 0;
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
        let alpha = shownAt(p.lifetime, p.currentLife, particle.fade_in) * particle.opacity;

        if (lean) alpha *= lean.level;
        context.globalAlpha = alpha;

        const particleSprite = spriteOf(p);

        const cx = entity.position.x + (spot?.x ?? 0) + p.localposition.x + swayOf(lean, particle.size || 5, p.lifetime, p.currentLife);
        const cy = entity.position.y + (spot?.y ?? 0) + p.localposition.y + hover;
        if (alpha > 0.003) drawSprite(context, particleSprite, cx, cy);
        if (glows) queueSprite(glowMatrix ??= context.getTransform(), particleSprite, cx, cy, alpha);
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
