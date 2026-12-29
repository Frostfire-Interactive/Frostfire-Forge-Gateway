/** While something in a window is pressed the window is not drawn anew: the button would be gone before the click. Returns whether it may be drawn now; when not, `draw` is called once it is let go. */
export function drawGuard(panel: () => HTMLElement | null, draw: () => void): () => boolean {
  let pressed = false, waits = false;
  window.addEventListener("pointerdown", (event) => { pressed = !!panel()?.contains(event.target as Node); }, true);
  window.addEventListener("click", () => { pressed = false; }, true);
  for (const end of ["pointerup", "pointercancel"]) window.addEventListener(end, () => {
    if (pressed) setTimeout(() => {
      pressed = false;
      if (waits) draw();
    }, 80);
  }, true);
  return () => {
    waits = pressed;
    return !pressed;
  };
}
