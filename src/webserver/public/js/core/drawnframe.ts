// What is drawn along with the game's frames. On a timer of its own it would make the browser put the page together for the
// frames the game leaves out as well: twice as often on a screen of 144 Hz.

const parts: ((now: number) => void)[] = [];

/** Has `draw` called after each frame of the game, or before it where WebGL draws the world: the map for the minimap is drawn on
 *  the game's own canvas then, and the frame goes over it (renderer.ts). */
export const afterFrame = (draw: (now: number) => void): void => void parts.push(draw);

/** The game's frame is drawn (renderer.ts). */
export function frameDrawn(now: number): void {
  for (const draw of parts) draw(now);
}
