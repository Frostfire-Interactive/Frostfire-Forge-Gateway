/** Whether the device is worked by touch. The question is asked many times a frame: the browser's answer is kept, and stays up to date by itself. */
let query: MediaQueryList | null | undefined;
let touch = false;
export function isTouchScreen(): boolean {
  if (query === undefined) {
    query = typeof window !== "undefined" ? window.matchMedia?.("(hover: none) and (pointer: coarse)") ?? null : null;
    touch = query?.matches ?? false;
    query?.addEventListener?.("change", (event) => { touch = event.matches; });
  }
  return touch;
}
