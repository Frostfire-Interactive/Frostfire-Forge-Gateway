import { drawSprite, particlePool, particleSprites } from "./particlesprites.js";
import { flickerAt, hoverAt, shownAt, swayOf } from "./particlelife.js";
import { queueSprite } from "./glowqueue.js";
import { applyWindVelocity } from "./windphysics.ts";
import { carryByWind, resetWind } from "./particlewind.ts";
import { windGust } from "./windgust.ts";
import { liveWind } from "./liveweather.ts";
import { spotFor } from "./facing.ts";
import { startWithin } from "./particlespread.ts";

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
        if (spot === null || (entity.live && !entity.live.has(particle.name || ''))) return;
        const sprite = particleSprites(particle)();
        const x = entity.position.x + Number(spot?.x ?? base?.x ?? 0), y = entity.position.y + Number(spot?.y ?? base?.y ?? 0) + hoverAt(particle, performance.now() / 1000);
        const shine = (particle.opacity ?? 1) * (particle.flicker ? flickerAt(Number(entity.id) || 0, performance.now() / 1000, particle.flicker).level : 1);
        context.globalCompositeOperation = sprite.blend;
        context.globalAlpha = shine;
        if (shine > 0.003) drawSprite(context, sprite, x, y);
        if ((particle.glow_intensity || 0) > 0) queueSprite(context.getTransform(), sprite, x, y, shine);
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = 1;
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

      const entityPosX = entity.position.x;
      const entityPosY = entity.position.y;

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
      const particleOpacity = particle.opacity;
      const glowIntensity = particle.glow_intensity || 0;

      context.globalCompositeOperation = 'lighter';
      // Clear any stray shadow state from earlier draws so it can't re-blur the sprite.
      context.shadowColor = 'transparent';
      context.shadowBlur = 0;

      const spriteOf = particleSprites(particle), hover = hoverAt(particle, seconds);
      const lean = particle.flicker ? flickerAt(Number(entity.id) || 0, seconds, particle.flicker) : null;
      context.globalCompositeOperation = spriteOf().blend; // a Normal blend or an image is laid over what is behind, not added as light
      // glowing: queued for the light layer to draw again above the ambience (glowqueue.ts) with the transform they were drawn with
      let glowMatrix: DOMMatrix | null = null;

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

        if (spot === null) continue; // not seen from this side: it lives on, for when they turn back

        let alpha = shownAt(p.lifetime, p.currentLife, particle.fade_in) * particleOpacity;

        if (lean) alpha *= lean.level;
        context.globalAlpha = alpha;

        const particleSprite = spriteOf(p);

        const cx = entityPosX + (spot?.x ?? 0) + p.localposition.x + swayOf(lean, particle.size || 5, p.lifetime, p.currentLife);
        const cy = entityPosY + (spot?.y ?? 0) + p.localposition.y + hover;
        if (alpha > 0.003) drawSprite(context, particleSprite, cx, cy);
        if (glowIntensity > 0) queueSprite(glowMatrix ??= context.getTransform(), particleSprite, cx, cy, alpha);
      }

      // Reset blend mode
      context.globalCompositeOperation = 'source-over';

      context.globalAlpha = 1;
}
