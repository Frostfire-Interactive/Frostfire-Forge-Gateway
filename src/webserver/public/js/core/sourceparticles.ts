import { particlePool, getParticleSprite, particleBrightness } from "./npc.js";
import { queueGlow } from "./glowqueue.js";
import { applyWindVelocity } from "./windphysics.ts";
import { carryByWind, resetWind } from "./particlewind.ts";
import { windGust } from "./windgust.ts";
import { liveWind } from "./liveweather.ts";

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

      const particleArray = entity.particleArrays[particle.name || ''];
      entity.lastEmitTime[particle.name || ''] += clampedDelta * 1000;

      while (entity.lastEmitTime[particle.name || ''] >= emitInterval && particleArray.length < (particle.amount || 1)) {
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
        newParticle.localposition.x = Number(particle.localposition?.x || 0) + (Math.random() < 0.5 ? -1 : 1) * Math.random() * Number(particle.spread?.x || 0) * 0.5;
        newParticle.localposition.y = Number(particle.localposition?.y || 0) + (Math.random() < 0.5 ? -1 : 1) * Math.random() * Number(particle.spread?.y || 0) * 0.5;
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
      const particleColor = particle.color || "white";
      const glowIntensity = particle.glow_intensity || 0;

      context.globalCompositeOperation = 'lighter';
      // Clear any stray shadow state from earlier draws so it can't re-blur the sprite.
      context.shadowColor = 'transparent';
      context.shadowBlur = 0;

      const particleSprite = getParticleSprite(particleColor, (particle.size || 5) / 2, glowIntensity, Number(particle.glow_radius) || 0, particleBrightness(particle), particle.image, particle.blend);
      context.globalCompositeOperation = particleSprite.blend; // a Normal blend or an image is laid over what is behind, not added as light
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

        const fadeInDur = p.lifetime * 0.4;
        const fadeOutDur = p.lifetime * 0.4;
        const lifeElapsed = p.lifetime - p.currentLife;
        let alpha;
        if (lifeElapsed < fadeInDur) {
          alpha = (lifeElapsed / fadeInDur) * particleOpacity;
        } else if (p.currentLife < fadeOutDur) {
          alpha = (p.currentLife / fadeOutDur) * particleOpacity;
        } else {
          alpha = particleOpacity;
        }

        context.globalAlpha = alpha;

        const cx = entityPosX + p.localposition.x;
        const cy = entityPosY + p.localposition.y;
        context.drawImage(
          particleSprite.canvas,
          cx - particleSprite.half,
          cy - particleSprite.half,
          particleSprite.half * 2,
          particleSprite.half * 2
        );
        if (glowIntensity > 0) queueGlow(glowMatrix ??= context.getTransform(), particleSprite.canvas, cx - particleSprite.half, cy - particleSprite.half, particleSprite.half * 2, particleSprite.half * 2, alpha);
      }

      // Reset blend mode
      context.globalCompositeOperation = 'source-over';

      context.globalAlpha = 1;
}
