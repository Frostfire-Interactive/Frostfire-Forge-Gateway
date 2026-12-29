import type { WorldContext } from "./glworld/context.js";

type Sign = (scene: CanvasRenderingContext2D) => void;

/** The scene of someone who is being painted on a picture of their own, and what lays there what the picture holds so far, or null. */
let painting: { scene: CanvasRenderingContext2D; lay: () => void } | null = null;

/** Has `paint` paint someone on a picture of their own, which `lay` lays on `scene` and empties. */
export function onOwnPicture(scene: CanvasRenderingContext2D, lay: () => void, paint: () => void): void {
  // (on a 2D canvas the light falls on all there is, so their signs stay in the picture)
  painting = (scene as Partial<Pick<WorldContext, "unlit">>).unlit ? { scene, lay } : null;
  try { paint(); } finally { painting = null; }
  lay();
}

/** Draws `sign` on the scene, over what was painted of its owner so far and under what comes after that, as without the picture: in
 *  it the light would fall on the sign too. False when none is painted. */
export function signBetween(sign: Sign): boolean {
  if (!painting) return false;
  const { scene, lay } = painting;
  lay();
  sign(scene);
  return true;
}
