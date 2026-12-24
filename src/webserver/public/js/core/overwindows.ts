/**
 * Whether an event happened on one of the game's windows or bars (".ui") rather than on the world. It goes by the path the
 * event took: a window that draws itself again on a click has taken the clicked button out of the page by the time the
 * page's own handlers run, and that button is in no window anymore.
 */
export function onWindows(event: Event): boolean {
  return event.composedPath().some((node) => (node as Partial<Element>).classList?.contains("ui") === true);
}
