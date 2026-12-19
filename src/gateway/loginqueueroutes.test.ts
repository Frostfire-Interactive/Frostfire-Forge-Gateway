import { describe, expect, test } from "bun:test";
import { handleLoginTurn, handleLoginsDone } from "./loginqueueroutes";
import { LoginQueue } from "./loginqueue";
import { askLoginTurn } from "../webserver/loginturn";
import { queueHint } from "../webserver/public/js/core/loginqueuetext";

const KEY = "k";
const post = (path: string, body: unknown) => new Request(`https://gateway${path}`, { method: "POST", body: JSON.stringify(body) });

function setup(perNode = 1) {
  const queue = new LoginQueue(() => ({ enabled: true, perNode, adaptive: false, minPerNode: 1, targetMs: 3_000, holdMs: 30_000 }), () => true);
  const deps = { queue, isValidAuthKey: (key: unknown) => key === KEY };
  const turn = async (account: string, token: string) =>
    (await handleLoginTurn(deps, post("/login-turn", { authKey: KEY, realm: "r", account, token, node: "n1" }))).json();
  return { queue, deps, turn };
}

describe("the login queue's routes", () => {
  test("a node's places are given in order, and a finished login lets the next one in", async () => {
    const { deps, turn } = setup();
    expect(await turn("a", "ta")).toMatchObject({ admitted: true, nodeId: "n1" });
    expect(await turn("b", "tb")).toMatchObject({ admitted: false, position: 1, nodeId: "n1" });
    const done = await handleLoginsDone(deps, post("/logins-done", { authKey: KEY, tokens: ["ta"] }));
    expect(done.status).toBe(200);
    expect(await turn("b", "tb2")).toMatchObject({ admitted: true, nodeId: "n1" });
  });

  test("a wrong key is refused, and so is a request it cannot read", async () => {
    const { deps } = setup();
    expect((await handleLoginTurn(deps, post("/login-turn", { authKey: "x", realm: "r", account: "a", token: "t" }))).status).toBe(401);
    expect((await handleLoginTurn(deps, post("/login-turn", { authKey: KEY, realm: "r", account: "", token: "t" }))).status).toBe(400);
    expect((await handleLoginsDone(deps, post("/logins-done", { authKey: "x", tokens: [] }))).status).toBe(401);
    expect((await handleLoginsDone(deps, post("/logins-done", { authKey: KEY, tokens: [5] }))).status).toBe(400);
    const notJson = new Request("https://gateway/logins-done", { method: "POST", body: "{" });
    expect((await handleLoginsDone(deps, notJson)).status).toBe(400);
  });
});

describe("the webserver's ask for a login's turn", () => {
  const answering = (status: number, body: unknown) => ({
    base: "https://gateway",
    key: KEY,
    fetch: async () => new Response(JSON.stringify(body), { status }),
  });

  test("a place in line is passed on for the page", async () => {
    expect(await askLoginTurn(answering(200, { admitted: false, position: 3, waiting: 9, etaSeconds: 12.2, nodeId: "n1" }), "r", "a", "t", "n1"))
      .toEqual({ queued: true, position: 3, waiting: 9, etaSeconds: 13 });
  });

  test("let in on the node it waited for", async () => {
    expect(await askLoginTurn(answering(200, { admitted: true, nodeId: "n2", waitedMs: 5 }), "r", "a", "t", "n1")).toEqual({ admitted: true, nodeId: "n2" });
  });

  test("a gateway that cannot be asked lets the login go ahead, never shuts it out", async () => {
    expect(await askLoginTurn(answering(500, {}), "r", "a", "t", "n1")).toEqual({ admitted: true, nodeId: "n1" });
    expect(await askLoginTurn({ base: "x", key: KEY, fetch: async () => { throw new Error("down"); } }, "r", "a", "t", "n1")).toEqual({ admitted: true, nodeId: "n1" });
    expect(await askLoginTurn({ base: "x", key: undefined, fetch: async () => new Response("{}") }, "r", "a", "t", "n1")).toEqual({ admitted: true, nodeId: "n1" });
    const hanging = { base: "x", key: KEY, fetch: (_url: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))) };
    expect(await askLoginTurn(hanging, "r", "a", "t", "n1", 20)).toEqual({ admitted: true, nodeId: "n1" });
  });
});

test("the loading screen says the place in line and the wait when it is known", () => {
  expect(queueHint(3, 9, null)).toBe("3 of 9 in line");
  expect(queueHint(3, 9, 12)).toBe("3 of 9 in line, about 12 s");
  expect(queueHint(40, 90, 150)).toBe("40 of 90 in line, about 3 min");
  // Never a place past the line's length.
  expect(queueHint(5, 2, null)).toBe("5 of 5 in line");
});
