// What is drawn along with the game's frames. On a timer of its own it would make the browser put the page together for the
// frames the game leaves out as well: twice as often on a screen of 144 Hz.

const parts: ((now: number) => void)[] = [];

/** Has `draw` called after each frame of the game. */
export const afterFrame = (draw: (now: number) => void): void => void parts.push(draw);

/** The game's frame is drawn (renderer.ts). */
export function frameDrawn(now: number): void {
  for (const draw of parts) draw(now);
}
