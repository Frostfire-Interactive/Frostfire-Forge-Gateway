import { describe, expect, test } from "bun:test";
import { ADAPT_MS, GRANT_MS, LoginQueue, STALE_MS, type LoginQueueSettings } from "./loginqueue";

function queue(settings: Partial<LoginQueueSettings> = {}, live: string[] = ["n1", "n2"]) {
  let now = 1_000_000;
  const nodes = new Set(live);
  const q = new LoginQueue(() => ({ enabled: true, perNode: 2, adaptive: false, minPerNode: 1, targetMs: 3_000, holdMs: 30_000, ...settings }), (_realm, node) => nodes.has(node), () => now);
  return { q, nodes, advance: (ms: number) => (now += ms) };
}

const admitted = (nodeId: string | null) => expect.objectContaining({ admitted: true, nodeId });

describe("login queue, one line per node", () => {
  test("a player not yet in line is asked for the node it would land on", async () => {
    const { q } = queue();
    expect(await q.turn("r", "a", "ta", null, 0)).toEqual({ admitted: false, needNode: true });
    expect(await q.turn("r", "a", "ta", "n1", 0)).toEqual(admitted("n1"));
  });

  test("a node lets logins in while it has room, then puts the rest in its line in order", async () => {
    const { q } = queue();
    expect(await q.turn("r", "a", "ta", "n1", 0)).toEqual(admitted("n1"));
    expect(await q.turn("r", "b", "tb", "n1", 0)).toEqual(admitted("n1"));
    expect(await q.turn("r", "c", "tc", "n1", 0)).toMatchObject({ admitted: false, position: 1, nodeId: "n1" });
    expect(await q.turn("r", "d", "td", "n1", 0)).toMatchObject({ admitted: false, position: 2 });
    // Asking again keeps the place and the node, with no node named.
    expect(await q.turn("r", "c", "tc2", null, 0)).toMatchObject({ admitted: false, position: 1, nodeId: "n1" });
  });

  test("a full node does not hold back another node's line", async () => {
    const { q } = queue({ perNode: 1 });
    await q.turn("r", "a", "ta", "n1", 0);
    expect(await q.turn("r", "b", "tb", "n1", 0)).toMatchObject({ admitted: false });
    expect(await q.turn("r", "c", "tc", "n2", 0)).toEqual(admitted("n2"));
  });

  test("a finished login lets the first in its node's line in, and a held ask is answered at once", async () => {
    const { q } = queue({ perNode: 1 });
    await q.turn("r", "a", "ta", "n1", 0);
    await q.turn("r", "c", "tc", "n2", 0);
    const waiting = q.turn("r", "b", "tb", "n1", 5_000);
    q.done(["tc"]);
    q.done(["ta"]);
    expect(await waiting).toEqual(admitted("n1"));
    expect(q.inProgressOn("n1")).toBe(1);
    expect(q.inProgressOn("n2")).toBe(0);
  });

  test("time in line is given when let in", async () => {
    const { q, advance } = queue({ perNode: 1 });
    await q.turn("r", "a", "ta", "n1", 0);
    await q.turn("r", "b", "tb", "n1", 0);
    advance(4_000);
    q.done(["ta"]);
    expect(await q.turn("r", "b", "tb", null, 0)).toMatchObject({ admitted: true, waitedMs: 4_000 });
  });

  test("a login never reported done is freed after its hold time", async () => {
    const { q, advance } = queue({ perNode: 1, holdMs: 1_000 });
    await q.turn("r", "a", "ta", "n1", 0);
    expect(await q.turn("r", "b", "tb", "n1", 0)).toMatchObject({ admitted: false });
    advance(1_001);
    q.sweep();
    expect(await q.turn("r", "b", "tb", null, 0)).toEqual(admitted("n1"));
  });

  test("a player who stops asking leaves the line, and a place not taken in time goes to the next", async () => {
    const { q, advance } = queue({ perNode: 1 });
    await q.turn("r", "a", "ta", "n1", 0);
    await q.turn("r", "b", "tb", "n1", 0);
    await q.turn("r", "c", "tc", "n1", 0);
    advance(STALE_MS - 1);
    await q.turn("r", "c", "tc", null, 0);
    advance(2);
    q.sweep();
    expect(q.waitingOn("n1")).toBe(1);
    // c is let in between its asks but does not come back for the place.
    q.done(["ta"]);
    expect(q.waitingOn("n1")).toBe(0);
    await q.turn("r", "d", "td", "n1", 0);
    advance(GRANT_MS + 1);
    q.sweep();
    expect(await q.turn("r", "d", "td", null, 0)).toEqual(admitted("n1"));
  });

  test("a player whose node went away joins the line of the node picked now", async () => {
    const { q, nodes } = queue({ perNode: 1 });
    await q.turn("r", "a", "ta", "n1", 0);
    await q.turn("r", "b", "tb", "n1", 0);
    nodes.delete("n1");
    expect(await q.turn("r", "b", "tb", null, 0)).toEqual({ admitted: false, needNode: true });
    expect(await q.turn("r", "b", "tb", "n2", 0)).toEqual(admitted("n2"));
  });

  test("off, or for a node the gateway does not list, every login is let in", async () => {
    const off = queue({ enabled: false, perNode: 1 }).q;
    for (const name of ["a", "b", "c"]) expect(await off.turn("r", name, name, "n1", 0)).toEqual(admitted("n1"));
    const { q } = queue({ perNode: 1 });
    for (const name of ["a", "b"]) expect(await q.turn("r", name, name, "gone", 0)).toEqual(admitted("gone"));
  });

  describe("adaptive limit", () => {
    const adaptive = { adaptive: true, perNode: 10, minPerNode: 2, targetMs: 1_000 };

    /** Lets `n` logins in on n1 and reports them done after `ms` each. */
    async function logins(q: LoginQueue, advance: (ms: number) => number, n: number, ms: number, tag: string) {
      const tokens: string[] = [];
      for (let i = 0; i < n; i++) {
        const token = `${tag}${i}`;
        const turn = await q.turn("r", token, token, "n1", 0);
        if (turn.admitted) tokens.push(token);
      }
      advance(ms);
      q.done(tokens);
      return tokens.length;
    }

    test("a node starts at its most", () => {
      const { q } = queue(adaptive);
      expect(q.limitOf("n1")).toBe(10);
    });

    test("slow logins cut the node's limit by a fifth, down to its least", async () => {
      const { q, advance } = queue(adaptive);
      await logins(q, advance, 10, 2_000, "a");
      advance(ADAPT_MS);
      q.sweep();
      expect(q.limitOf("n1")).toBe(8);
      for (let round = 0; round < 10; round++) {
        await logins(q, advance, q.limitOf("n1"), 2_000, `r${round}-`);
        advance(ADAPT_MS);
        q.sweep();
      }
      expect(q.limitOf("n1")).toBe(2);
    });

    test("quick logins on a node using its whole limit raise it by one, up to its most", async () => {
      const { q, advance } = queue(adaptive);
      await logins(q, advance, 10, 2_000, "a");
      advance(ADAPT_MS);
      q.sweep();
      expect(q.limitOf("n1")).toBe(8);
      for (let round = 0; round < 5; round++) {
        await logins(q, advance, 10, 100, `r${round}-`);
        advance(ADAPT_MS);
        q.sweep();
      }
      expect(q.limitOf("n1")).toBe(10);
    });

    test("quick logins on a node not using its limit leave it as it is", async () => {
      const { q, advance } = queue(adaptive);
      await logins(q, advance, 10, 2_000, "a");
      advance(ADAPT_MS);
      q.sweep();
      for (let round = 0; round < 3; round++) {
        await logins(q, advance, 5, 100, `r${round}-`);
        advance(ADAPT_MS);
        q.sweep();
      }
      expect(q.limitOf("n1")).toBe(8);
    });

    test("logins still in progress past the target cut the limit, with none done", async () => {
      const { q, advance } = queue(adaptive);
      for (let i = 0; i < 3; i++) await q.turn("r", `s${i}`, `s${i}`, "n1", 0);
      advance(1_500);
      q.sweep();
      expect(q.limitOf("n1")).toBe(8);
    });

    test("a full node lets players in at its adapted limit", async () => {
      const { q, advance } = queue(adaptive);
      await logins(q, advance, 10, 2_000, "a");
      advance(ADAPT_MS);
      q.sweep();
      let let_in = 0;
      for (let i = 0; i < 10; i++) if ((await q.turn("r", `b${i}`, `b${i}`, "n1", 0)).admitted) let_in++;
      expect(let_in).toBe(8);
    });
  });
});

describe("login queue while the realm's cluster is starting", () => {
  function starting(settings: Partial<LoginQueueSettings> = {}) {
    let now = 1_000_000;
    let ready = false;
    const q = new LoginQueue(
      () => ({ enabled: true, perNode: 2, adaptive: false, minPerNode: 1, targetMs: 3_000, holdMs: 30_000, ...settings }),
      (_realm, node) => node === "n1",
      () => now,
      (realm) => realm !== "r" || ready,
    );
    return { q, up: () => { ready = true; }, advance: (ms: number) => (now += ms) };
  }

  test("no one is let in until the realm is up, though the node has room; they wait in order, told it is starting", async () => {
    const { q, up } = starting();
    expect(await q.turn("r", "a", "ta", "n1", 0)).toMatchObject({ admitted: false, position: 1, starting: true, etaSeconds: null });
    expect(await q.turn("r", "b", "tb", "n1", 0)).toMatchObject({ admitted: false, position: 2, starting: true });
    up();
    q.sweep();
    expect(await q.turn("r", "a", "ta", null, 0)).toEqual(admitted("n1"));
    expect(await q.turn("r", "b", "tb", null, 0)).toEqual(admitted("n1"));
  });

  test("another realm that is up is not held back", async () => {
    const { q } = starting();
    expect(await q.turn("other", "a", "ta", "n1", 0)).toEqual(admitted("n1"));
  });

  test("with the queue off, logins still wait for the realm, then are all let in at once", async () => {
    const { q, up } = starting({ enabled: false });
    expect(await q.turn("r", "a", "ta", "n1", 0)).toMatchObject({ admitted: false, starting: true });
    expect(await q.turn("r", "b", "tb", "n1", 0)).toMatchObject({ admitted: false, starting: true });
    expect(await q.turn("r", "c", "tc", "n1", 0)).toMatchObject({ admitted: false, position: 3, starting: true });
    up();
    for (const [account, token] of [["a", "ta"], ["b", "tb"], ["c", "tc"]]) expect(await q.turn("r", account!, token!, null, 0)).toEqual(admitted("n1"));
  });

  test("a held ask is answered when the realm comes up", async () => {
    const { q, up } = starting();
    const asking = q.turn("r", "a", "ta", "n1", 5_000);
    up();
    q.sweep();
    expect(await asking).toEqual(admitted("n1"));
  });
});
