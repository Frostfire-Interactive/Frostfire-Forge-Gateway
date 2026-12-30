/** The wait before the first attempt. */
export const RECONNECT_FIRST_DELAY_MS = 2000;
/** The longest wait between two attempts. */
export const RECONNECT_MAX_DELAY_MS = 15000;
/** How long after the loss the client keeps trying. */
export const RECONNECT_WINDOW_MS = 10 * 60 * 1000;

/** The wait before attempt `attempt` (1 for the first): doubled after each failure, up to the cap. */
export function reconnectDelay(attempt: number): number {
  const doublings = Math.max(0, Math.min(attempt - 1, 16));
  return Math.min(RECONNECT_FIRST_DELAY_MS * 2 ** doublings, RECONNECT_MAX_DELAY_MS);
}

/** Whether another attempt is made: the connection was lost at `lostAt`, and it is `now`. */
export function keepReconnecting(lostAt: number, now: number): boolean {
  return now - lostAt < RECONNECT_WINDOW_MS;
}

let motdShown: string | null = null;

/**
 * Whether a guild's message of the day is shown: not when this page showed the same one last. The server sends it at every
 * login, and a reconnect is one too.
 */
export function isNewMotd(message: string): boolean {
  if (message === motdShown) return false;
  motdShown = message;
  return true;
}

/** The built files a page names: they get another name with every change. */
export function builtFiles(html: string): string[] {
  return [...html.matchAll(/(?:src|href)="[^"]*?(chunk-[^"?]+)/g)].map((found) => found[1]!);
}

/** Whether the page that is served now (`served`) is a newer build than the one that is open, whose files are `open`. */
export function isNewerBuild(served: string, open: string[]): boolean {
  return builtFiles(served).some((file) => !open.some((path) => path.includes(file)));
}

/** Whether the Gateway serves a newer client than this page is: an update restarts the servers while pages stay open. */
export async function hasNewerClient(): Promise<boolean> {
  try {
    const answer = await fetch(window.location.pathname, { cache: "no-store" });
    if (!answer.ok || answer.redirected) return false;
    const open = [...document.querySelectorAll("script[src], link[href]")].map((element) => element.getAttribute("src") ?? element.getAttribute("href") ?? "");
    return isNewerBuild(await answer.text(), open);
  } catch {
    return false;
  }
}
