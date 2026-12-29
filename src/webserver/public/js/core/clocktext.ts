/** "4:07" for a time in ms. In a file of its own: what draws the world needs it, and must not pull a window's imports in with it. */
export function clockText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
