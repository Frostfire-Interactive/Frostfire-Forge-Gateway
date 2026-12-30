// The ground a spell lies on. The spell shows itself: flames burn at spots spread out to where it hurts, all else rises from or comes
// down on any place of it (placeOn). Under that lies only a soft even glow in its color. No ring, and nothing
// changes while the spell lasts.

export type Color = [number, number, number];
export const HEAL: Color = [96, 200, 104], HARM: Color = [214, 92, 40], FAR: Color = [190, 40, 40];

/** How far apart the spots are, and how far the outermost stay from the edge (px); and how far from its spot a flame's particle
 *  starts, as a share of its size: further, and small ones are seen one by one and not as a flame. */
const APART = 38, INSIDE = 5, BESIDE = 0.1;
/** The turn from one spot to the next (the golden angle), by which any number of them cover a circle evenly. */
const TURN = Math.PI * (3 - Math.sqrt(5));

type Spot = { x: number; y: number };
/** Spots spread over a circle of `radius`, the outermost close to its edge: evenly, but not in a pattern. */
export function spotsOn(radius: number, random: () => number = Math.random): Spot[] {
  const count = Math.max(1, Math.round((Math.PI * radius * radius) / (APART * APART)));
  return Array.from({ length: count }, (_, i) => {
    if (count === 1) return { x: 0, y: 0 };
    const out = (radius - INSIDE) * Math.sqrt((i + 0.15 + random() * 0.7) / count), turn = i * TURN + (random() - 0.5) * Math.min(1, (APART * 0.6) / Math.max(1, out));
    return { x: Math.cos(turn) * out, y: Math.sin(turn) * out };
  });
}

/** Whether a particle is part of a flame: it rises and narrows. */
const burns = (particle: any): boolean => Number(particle?.velocity?.y ?? 0) < 0 && Number(particle?.size_end) > 0 && Number(particle.size_end) < (Number(particle.size) || 5);

/** Where on the ground of a spell each of its particles starts, from its middle. */
export function placeOn(radius: number, random: () => number = Math.random): (particle?: any) => Spot {
  const spots = spotsOn(radius, random), turns = new Map<string, number>();
  return (particle) => {
    // (what falls starts above where it comes down)
    const fromX = Number(particle?.localposition?.x) || 0, fromY = Number(particle?.localposition?.y) || 0;
    if (burns(particle)) {
      // (each spot in its turn, so that none goes out)
      const name = particle.name || "", beside = (Number(particle.size) || 5) * BESIDE, turn = turns.get(name) ?? Math.floor(random() * spots.length), spot = spots[turn % spots.length]!;
      turns.set(name, turn + 1);
      return { x: spot.x + fromX + (random() * 2 - 1) * beside, y: spot.y + fromY + (random() * 2 - 1) * beside };
    }
    const out = Math.sqrt(random()) * radius, turn = random() * Math.PI * 2;
    return { x: fromX + Math.cos(turn) * out, y: fromY + Math.sin(turn) * out };
  };
}

/** How strong the glow is, from its middle (0) to where the spell ends (1): even over most of it, then gone without a line over
 *  the last `soft` of the way. */
export function glowAt(far: number, soft = 0.45): number {
  const left = Math.max(0, Math.min(1, (1 - far) / soft));
  return left * left * (3 - 2 * left);
}

/** The width of a glow's picture (px). */
const PICTURE = 128;
/** How strong the glow is and how softly it ends: under a spell, and where the player aims one, which has to show its reach by itself. */
const UNDER = { strength: 0.16, soft: 0.45 }, AIMED = { strength: 0.42, soft: 0.14 };
const glows = new Map<string, HTMLCanvasElement>();

function glowOf(color: Color, aimed: boolean): HTMLCanvasElement {
  const key = `${color.join()}:${aimed}`, { strength, soft } = aimed ? AIMED : UNDER;
  let made = glows.get(key);
  if (made) return made;
  made = document.createElement("canvas");
  made.width = made.height = PICTURE;
  const g = made.getContext("2d")!, image = g.createImageData(PICTURE, PICTURE), middle = (PICTURE - 1) / 2;
  for (let y = 0; y < PICTURE; y++) for (let x = 0; x < PICTURE; x++) image.data.set([...color, 255 * strength * glowAt(Math.hypot(x - middle, y - middle) / middle, soft)], (y * PICTURE + x) * 4);
  g.putImageData(image, 0, 0);
  glows.set(key, made);
  return made;
}

/** Draws the glow of a spell that reaches `radius` px around (x, y), or of one the player is aiming there. */
export function drawGlow(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: Color, aimed = false): void {
  const smooth = context.imageSmoothingEnabled;
  context.imageSmoothingEnabled = true;
  context.drawImage(glowOf(color, aimed), x - radius, y - radius, radius * 2, radius * 2);
  context.imageSmoothingEnabled = smooth;
}
