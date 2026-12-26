/** Turned by this after the one before, any number of particles in a row lie evenly around a ring (the golden angle). */
const NEXT_ON_RING = Math.PI * (3 - Math.sqrt(5));

/**
 * Where a particle starts, from its position: anywhere within its spread, or with `ring` on the edge of the oval that
 * fits in it. One on a ring has its `angle`, to keep on the particle: `last` is the newest one out, and the next takes its
 * place from it, so that they cover the ring evenly and many of them make it solid.
 */
export function startWithin(particle: any, last?: { angle?: number } | null, random: () => number = Math.random): { x: number; y: number; angle?: number } {
  // a whole ring is drawn around the middle: its spread is the oval it follows
  if (particle?.shape === "ring") return { x: 0, y: 0 };
  const halfX = (Number(particle?.spread?.x) || 0) / 2, halfY = (Number(particle?.spread?.y) || 0) / 2;
  if (particle?.ring) {
    const angle = last?.angle === undefined ? random() * Math.PI * 2 : (last.angle + NEXT_ON_RING) % (Math.PI * 2);
    return { x: Math.cos(angle) * halfX, y: Math.sin(angle) * halfY, angle };
  }
  return { x: (random() * 2 - 1) * halfX, y: (random() * 2 - 1) * halfY };
}
