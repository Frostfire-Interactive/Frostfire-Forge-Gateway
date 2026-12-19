import type { LoginQueue } from "./loginqueue";

/** The longest realm, account, token or node name taken. */
const MAX_NAME = 200;
/** The most tickets one /logins-done report may name (an engine sends what finished in the last fifth of a second). */
const MAX_TOKENS = 2_000;

export interface LoginQueueRouteDeps {
  queue: Pick<LoginQueue, "turn" | "done">;
  isValidAuthKey(key: unknown): boolean;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const isName = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= MAX_NAME;

/**
 * POST /login-turn, from the webserver as a page asks for its connection token: whether the login may go to its node now,
 * or its place in that node's line. `node` is the node the webserver would send it to; absent, the answer may ask for one.
 */
export async function handleLoginTurn(deps: LoginQueueRouteDeps, req: Request): Promise<Response> {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid login turn request" });
  }
  if (!deps.isValidAuthKey(body?.authKey)) return json(401, { error: "Invalid authentication key" });
  const { realm, account, token } = body ?? {};
  const node = body?.node === null || body?.node === undefined || body?.node === "" ? null : body.node;
  if (!isName(realm) || !isName(account) || !isName(token) || (node !== null && !isName(node))) {
    return json(400, { error: "Invalid login turn request" });
  }
  return json(200, await deps.queue.turn(realm, account, token, node, 0));
}

/** POST /logins-done, from an engine: the logins it finished (sent into the world, refused or closed), by ticket token. */
export async function handleLoginsDone(deps: LoginQueueRouteDeps, req: Request): Promise<Response> {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid logins-done report" });
  }
  if (!deps.isValidAuthKey(body?.authKey)) return json(401, { error: "Invalid authentication key" });
  const tokens = body?.tokens;
  if (!Array.isArray(tokens) || tokens.length > MAX_TOKENS || !tokens.every(isName)) return json(400, { error: "Invalid logins-done report" });
  deps.queue.done(tokens);
  return json(200, { ok: true });
}
