/**
 * Tells a desktop app that hosts the client in a WebView2 window (for example to show it in Discord)
 * where the player is, which character they play and on which realm. In a normal browser there is no
 * host and nothing is sent.
 */
const last: Record<string, string | null | undefined> = {};

function host(): { postMessage(message: unknown): void } | null {
  return (window as any).chrome?.webview ?? null;
}

/** Whether a desktop app hosts the client, so work done only for it can be skipped in a browser. */
export function hasDesktopHost(): boolean {
  return host() !== null;
}

function report(type: string, value: string | null): void {
  if (last[type] === value) return;
  last[type] = value;
  host()?.postMessage({ type, value });
}

/** The area the player is in, as its banner shows it, or null outside every zone. Sent only when it changes. */
export function reportArea(area: string | null): void {
  report("area", area);
}

/** The name of the character being played. */
export function reportCharacter(name: string | null): void {
  report("character", name);
}

/** The name of the realm the client is connected to. */
export function reportRealm(name: string | null): void {
  report("realm", name);
}
