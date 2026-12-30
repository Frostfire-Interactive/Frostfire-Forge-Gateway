import { FADE_IN } from "./particlelife.js";
import { directionsOf } from "./facing.js";
import { shapeOf } from "./particleshape.js";
import { HOVER_TIME } from "./particlelife.js";
import { movesOf } from "./particlemotion.js";
// Global particle registry for resolving particle names to definitions
export const particleRegistry: Map<string, any> = new Map();

// Helper function to ensure particle has all required properties
export function normalizeParticle(particle: any): any {
  return {
    name: particle.name || 'unknown',
    size: particle.size !== undefined ? particle.size : 5,
    color: particle.color || '#ffffff',
    velocity: particle.velocity || { x: 0, y: 0 },
    lifetime: particle.lifetime !== undefined ? particle.lifetime : 1000,
    scale: particle.scale !== undefined ? particle.scale : 1,
    opacity: particle.opacity !== undefined ? particle.opacity : 1,
    visible: particle.visible !== false,
    gravity: particle.gravity || { x: 0, y: 0 },
    localposition: particle.localposition || { x: 0, y: 0 },
    // where it sits for each way a character faces (facing.ts); null = localposition for all of them
    directions: directionsOf(particle.directions),
    interval: particle.interval !== undefined ? particle.interval : 10,
    amount: particle.amount !== undefined ? particle.amount : 1,
    staggertime: particle.staggertime !== undefined ? particle.staggertime : 0,
    currentLife: particle.currentLife || null,
    initialVelocity: particle.initialVelocity || null,
    spread: particle.spread || { x: 0, y: 0 },
    ring: particle.ring === true || particle.ring === 1,
    shape: shapeOf(particle.shape),
    hover: Math.max(0, Number(particle.hover) || 0),
    hover_time: Number(particle.hover_time) > 0 ? Number(particle.hover_time) : HOVER_TIME,
    // how it sets off, flies and tumbles, and how hot its middle is (particlemotion.ts, particlecut.ts)
    ...movesOf(particle),
    weather: particle.weather || 'none',
    affected_by_weather: particle.affected_by_weather || false,
    zIndex: particle.zIndex !== undefined ? particle.zIndex : 0,
    affected_by_time: particle.affected_by_time || false,
    time_on: particle.time_on || null,
    time_off: particle.time_off || null,
    glow_intensity: particle.glow_intensity !== undefined ? particle.glow_intensity : 0,
    glow_radius: particle.glow_radius !== undefined ? Number(particle.glow_radius) || 0 : 0,
    static_light: particle.static_light === true || particle.static_light === 1,
    brightness: particle.brightness !== undefined && particle.brightness !== null && Number.isFinite(Number(particle.brightness)) ? Math.max(0, Number(particle.brightness)) : 1,
    // the sprite emitted in place of the round dot (particleimages.ts); null = the dot
    image: typeof particle.image === "string" && particle.image.trim() ? particle.image.trim() : null,
    // how it is drawn over what is behind it: "light" adds its light, "normal" lays its colour over it (npc.ts)
    blend: particle.blend === "normal" ? "normal" : "light",
    // what it becomes as it ages, how it wavers and how much of the dark its light lifts (particlelife.ts, lightmap.ts)
    color_end: typeof particle.color_end === "string" && particle.color_end ? particle.color_end : null,
    size_end: Math.max(0, Number(particle.size_end) || 0),
    flicker: Math.min(1, Math.max(0, Number(particle.flicker) || 0)),
    ground_light: Math.min(1, Math.max(0, Number(particle.ground_light) || 0)),
    fade_in: particle.fade_in !== undefined && particle.fade_in !== null && Number.isFinite(Number(particle.fade_in)) ? Math.min(1, Math.max(0, Number(particle.fade_in))) : FADE_IN
  };
}

// Helper function to resolve particle names to full definitions
export function resolveParticles(particles: any[]): any[] {
  if (!Array.isArray(particles)) return [];

  return particles.map((p: any) => {
    // If it's already a full object with properties, normalize it
    if (typeof p === 'object' && p !== null && p.name && p.size !== undefined) {
      return normalizeParticle(p);
    }
    // If it's a string, look up the full definition
    if (typeof p === 'string') {
      const definition = particleRegistry.get(p);
      if (definition) {
        return normalizeParticle(definition);
      }
      // Create default particle for unknown name
      return normalizeParticle({ name: p });
    }
    // If it's an object with a name property, look it up
    if (typeof p === 'object' && p !== null && p.name && typeof p.name === 'string') {
      const definition = particleRegistry.get(p.name);
      if (definition) {
        return normalizeParticle(definition);
      }
      return normalizeParticle(p);
    }
    // Return normalized particle
    return normalizeParticle(p);
  });
}

/** Particles of a spell, by name or whole. A name the server never sent shows nothing. */
export function spellParticles(particles: unknown): any[] {
  if (!Array.isArray(particles)) return [];
  return particles.flatMap((p) => {
    const definition = typeof p === "string" ? particleRegistry.get(p) ?? byName(p) : p;
    return definition && typeof definition === "object" ? [normalizeParticle(definition)] : [];
  });
}

/** The server matches names without regard to case. */
function byName(name: string): any {
  const wanted = name.toLowerCase();
  for (const [key, definition] of particleRegistry) if (key.toLowerCase() === wanted) return definition;
  return undefined;
}
