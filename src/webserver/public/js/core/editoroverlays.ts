/** What the map editor has drawn over the world while it is open (renderer.ts): the grid, and the marked tiles of the
 *  layer picked in it (collision, no PVP, shadow). */
export const editorOverlays = { grid: false, collision: false, noPvp: false, shadows: false };

/** Takes them all off (the editor closed). */
export function clearEditorOverlays(): void {
  editorOverlays.grid = editorOverlays.collision = editorOverlays.noPvp = editorOverlays.shadows = false;
}
