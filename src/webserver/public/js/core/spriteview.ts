// The part of the world on the screen this frame. Particles outside it live on, but are not drawn: a town has many chimneys
// and lamps around the screen, and each of their particles costs as much to draw there as on it.

type View = { left: number; top: number; right: number; bottom: number };

let view: View | null = null;

/** Sets what is on the screen, from the transform the world is drawn with. Null while anything but the world is drawn: all of it is seen then. */
export function setSpriteView(m: { a: number; d: number; e: number; f: number } | null, width = 0, height = 0): void {
  view = m && m.a > 0 && m.d > 0 ? { left: -m.e / m.a, top: -m.f / m.d, right: (width - m.e) / m.a, bottom: (height - m.f) / m.d } : null;
}

/** Whether any of a picture reaching `half` to each side of (x, y) is on the screen. */
export const inSpriteView = (x: number, y: number, half: number): boolean =>
  !view || (x + half >= view.left && x - half <= view.right && y + half >= view.top && y - half <= view.bottom);

/** Draws what is moved or scaled on its way to the screen, so that where it is says nothing about whether it is seen. */
export function withoutSpriteView(draw: () => void): void {
  const was = view;
  view = null;
  try { draw(); } finally { view = was; }
}
