/** How long the webserver waits for the gateway's answer to a login turn before letting the login go ahead. */
export const TURN_TIMEOUT_MS = 2_000;

export interface TurnFetch {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  base: string;
  key: string | undefined;
}

/** What the page is told while it waits (it asks again every second). */
export interface Queued {
  queued: true;
  position: number;
  waiting: number;
  etaSeconds: number | null;
  /** The realm's servers are still starting: no one is let in yet. */
  starting?: true;
}

export type LoginTurn = { admitted: true; nodeId: string | null } | Queued;

/**
 * Asks the gateway's login queue (gateway/loginqueue.ts) whether a login may go to `nodeId` now. A gateway that cannot be
 * asked, or answers in a way not understood, lets the login go ahead: the queue protects the nodes, it never shuts the door.
 */
export async function askLoginTurn(deps: TurnFetch, realm: string, account: string, token: string, nodeId: string, timeoutMs = TURN_TIMEOUT_MS): Promise<LoginTurn> {
  const ahead: LoginTurn = { admitted: true, nodeId };
  if (!deps.key) return ahead;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  try {
    const response = await deps.fetch(`${deps.base}/login-turn`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authKey: deps.key, realm, account, token, node: nodeId }),
      signal: stop.signal,
    });
    if (!response.ok) return ahead;
    const turn = await response.json();
    if (turn?.admitted === true) return { admitted: true, nodeId: typeof turn.nodeId === "string" ? turn.nodeId : nodeId };
    if (turn?.admitted === false && Number.isFinite(turn.position)) {
      return {
        queued: true,
        position: Math.max(1, Math.floor(turn.position)),
        waiting: Math.max(1, Math.floor(Number(turn.waiting) || 1)),
        etaSeconds: Number.isFinite(turn.etaSeconds) ? Math.max(0, Math.ceil(turn.etaSeconds)) : null,
        ...(turn.starting === true ? { starting: true as const } : {}),
      };
    }
    return ahead;
  } catch {
    return ahead;
  } finally {
    clearTimeout(timer);
  }
}
