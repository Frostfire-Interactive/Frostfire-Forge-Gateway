/** The light a glowing particle throws on the ground round what it is on (lightmap.ts), at full night. */

/** How a light fades from its middle to its edge: [how far out, how strong]. */
export const LIGHT_STOPS: ReadonlyArray<readonly [number, number]> = [[0, 0.85], [0.25, 0.5], [0.55, 0.18], [0.8, 0.05], [1, 0]];

/** How far it reaches in pixels and how strong it is, or null where the game gives none: a glow under 1, or a size under 6.
 *  Its opacity does not count, so a particle that cannot be seen itself still lights the ground. */
export function groundLight(particle: { size?: unknown; glow_intensity?: unknown; glow_radius?: unknown }, brightness: number): { radius: number; strength: number } | null {
  const glow = Number(particle.glow_intensity) || 0, size = Number(particle.size) || 5;
  if (size < 6 || glow < 1) return null;
  const reach = Number(particle.glow_radius) > 0 ? Number(particle.glow_radius) : Math.max(6, size);
  return { radius: size + reach * 2, strength: Math.min(0.7, 0.04 * glow) * brightness };
}
