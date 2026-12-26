// Which side of the screen a phone's notch is on when it is held sideways. An iPhone leaves room for one on both sides
// (env(safe-area-inset-left) and -right are the same), so the interface stood away from a side that has none. css/game.css
// reads --notch-left and --notch-right, which these classes give their room.

export type NotchSide = "left" | "right" | null;

/** `turned`: how far the phone is turned from upright, in degrees. A quarter to the left has its top, and the notch, at the left. */
export function notchSide(turned: number): NotchSide {
  const angle = ((turned % 360) + 360) % 360;
  return angle === 90 ? "left" : angle === 270 ? "right" : null;
}

function place(): void {
  const side = notchSide(Number((window as any).orientation ?? screen.orientation?.angle ?? 0));
  document.documentElement.classList.toggle("notch-left", side === "left");
  document.documentElement.classList.toggle("notch-right", side === "right");
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  place();
  // (turned from one side to the other the page keeps its size: only these say so)
  window.addEventListener("orientationchange", place);
  window.addEventListener("resize", place);
  screen.orientation?.addEventListener?.("change", place);
}
