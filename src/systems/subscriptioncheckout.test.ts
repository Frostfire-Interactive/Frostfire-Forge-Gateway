import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { SQL } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sqlWrapper } from "../controllers/sqlescape";

let db: any;

mock.module("../controllers/sqldatabase", () => ({
  default: async (sql: string, values: any[] = []) => db.unsafe(sqlWrapper(sql, values, "sqlite")),
}));

const kept = { ...process.env };
const NAMES = ["DATABASE_ENGINE", "GATEWAY_GAME_SERVER_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID", "DOMAIN"];
process.env.DATABASE_ENGINE = "sqlite";
process.env.GATEWAY_GAME_SERVER_SECRET = "shared-test-secret";
process.env.STRIPE_SECRET_KEY = "sk_test_FromTheEnv1";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_FromTheEnv1";
process.env.STRIPE_PRICE_ID = "price_FromTheEnv";
process.env.DOMAIN = "http://localhost";

const subscription = await import("./subscription");

// ------------------------------------------------------------ a fake Stripe

type Call = { method: string; path: string; params: URLSearchParams };
let calls: Call[] = [];
/** What the fake Stripe holds: subscriptions by customer, stray ones found by the account in their metadata, open checkouts. */
let stripe: {
  subscriptionsByCustomer: Record<string, any[]>;
  searchHits: any[];
  openSessions: Record<string, string[]>;
  sessions: Record<string, any>;
  subscriptions: Record<string, any>;
  events: any[];
};
const realFetch = globalThis.fetch;
const PERIOD_END = 1893456000; // 2030-01-01, seconds

globalThis.fetch = (async (input: any, init?: any) => {
  const url = new URL(String(input));
  if (url.hostname !== "api.stripe.com") return realFetch(input, init);
  const method = init?.method ?? "GET";
  const params = method === "GET" ? url.searchParams : new URLSearchParams(String(init?.body ?? ""));
  calls.push({ method, path: url.pathname, params });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  if (method === "POST" && url.pathname === "/v1/customers") return reply({ id: "cus_New1" });
  if (method === "GET" && url.pathname === "/v1/events") {
    const from = Number(params.get("created[gte]") ?? 0);
    // (newest first, as Stripe lists them)
    return reply({ data: stripe.events.filter((e) => e.created >= from).sort((a, b) => b.created - a.created), has_more: false });
  }
  if (method === "GET" && url.pathname === "/v1/subscriptions") return reply({ data: stripe.subscriptionsByCustomer[params.get("customer") ?? ""] ?? [] });
  if (method === "GET" && url.pathname === "/v1/subscriptions/search") return reply({ data: stripe.searchHits });
  if (method === "GET" && url.pathname === "/v1/checkout/sessions") return reply({ data: (stripe.openSessions[params.get("customer") ?? ""] ?? []).map((id) => ({ id, status: "open" })) });
  const expire = url.pathname.match(/^\/v1\/checkout\/sessions\/(cs_\w+)\/expire$/);
  if (method === "POST" && expire) return reply({ id: expire[1], status: "expired" });
  if (method === "POST" && url.pathname === "/v1/checkout/sessions") return reply({ id: "cs_test_Made", url: "https://checkout.stripe.com/c/pay/cs_test_Made" });
  const session = url.pathname.match(/^\/v1\/checkout\/sessions\/(cs_\w+)$/);
  if (method === "GET" && session) return stripe.sessions[session[1]] ? reply(stripe.sessions[session[1]]) : reply({ error: { type: "invalid_request_error" } }, 404);
  const sub = url.pathname.match(/^\/v1\/subscriptions\/(sub_\w+)$/);
  if (method === "GET" && sub) return stripe.subscriptions[sub[1]] ? reply(stripe.subscriptions[sub[1]]) : reply({ error: { type: "invalid_request_error" } }, 404);
  return reply({ error: { type: "unexpected", message: `${method} ${url.pathname}` } }, 500);
}) as typeof fetch;

const ACCOUNTS = "CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, role INTEGER DEFAULT 0, guest_mode INTEGER DEFAULT 0)";
const account = async (name: string) => (await db.unsafe(`SELECT id, subscribed, subscription_ends, stripe_customer_id FROM accounts WHERE username = '${name}'`))[0];
const active = (id: string, customer: string, accountId: string) =>
  ({ id, status: "active", customer, metadata: { account_id: accountId }, items: { data: [{ current_period_end: PERIOD_END }] } });

beforeEach(async () => {
  db = new SQL({ adapter: "sqlite", filename: ":memory:" });
  await db.unsafe(ACCOUNTS);
  expect(await subscription.ensureSubscriptionSchema()).toBe(true);
  await subscription.loadSavedSettings();
  await subscription.syncSubscriptionStatus();
  await db.unsafe("INSERT INTO accounts (username) VALUES ('buyer'), ('other')");
  calls = [];
  stripe = { subscriptionsByCustomer: {}, searchHits: [], openSessions: {}, sessions: {}, subscriptions: {}, events: [] };
});

afterAll(() => {
  globalThis.fetch = realFetch;
  for (const name of NAMES) {
    if (kept[name] === undefined) delete process.env[name];
    else process.env[name] = kept[name];
  }
});

describe("starting a checkout", () => {
  test("an account without a Stripe customer gets one first, kept on the account and used for the checkout", async () => {
    const reply = await subscription.createCheckout("buyer");
    expect(reply).toEqual({ status: 200, body: { url: "https://checkout.stripe.com/c/pay/cs_test_Made" } });
    const made = calls.find((c) => c.method === "POST" && c.path === "/v1/customers")!;
    expect(made.params.get("metadata[account_id]")).toBe("1");
    expect((await account("buyer")).stripe_customer_id).toBe("cus_New1");
    const checkout = calls.find((c) => c.method === "POST" && c.path === "/v1/checkout/sessions")!;
    expect(checkout.params.get("customer")).toBe("cus_New1");
  });

  test("the page Stripe sends the player back to carries the checkout's id, so the gateway can confirm it without the webhook", async () => {
    await subscription.createCheckout("buyer");
    const checkout = calls.find((c) => c.method === "POST" && c.path === "/v1/checkout/sessions")!;
    expect(checkout.params.get("success_url")).toBe("http://localhost/manage-profile?subscription=success&session_id={CHECKOUT_SESSION_ID}");
  });

  test("a customer who already pays is not sent to pay again: the account is set subscribed instead", async () => {
    await db.unsafe("UPDATE accounts SET stripe_customer_id = 'cus_Old' WHERE username = 'buyer'");
    stripe.subscriptionsByCustomer.cus_Old = [active("sub_Paid", "cus_Old", "1")];
    const reply = await subscription.createCheckout("buyer");
    expect(reply.status).toBe(400);
    expect(String((reply.body as any).message)).toContain("already subscribed");
    expect(await account("buyer")).toMatchObject({ subscribed: 1, subscription_ends: PERIOD_END * 1000 });
    expect(calls.some((c) => c.method === "POST" && c.path === "/v1/checkout/sessions")).toBe(false);
  });

  test("a subscription Stripe holds for the account that the account never heard of is found, linked and not paid for twice", async () => {
    stripe.searchHits = [active("sub_Stray", "cus_Stray", "1")];
    const reply = await subscription.createCheckout("buyer");
    expect(reply.status).toBe(400);
    expect(await account("buyer")).toMatchObject({ subscribed: 1, stripe_customer_id: "cus_Stray" });
    const search = calls.find((c) => c.path === "/v1/subscriptions/search")!;
    expect(search.params.get("query")).toBe("metadata['account_id']:'1' AND status:'active'");
    expect(calls.some((c) => c.method === "POST" && c.path === "/v1/checkout/sessions")).toBe(false);
  });

  test("a checkout left open (another tab, an earlier click) is closed before a new one starts, so only one can be paid", async () => {
    await db.unsafe("UPDATE accounts SET stripe_customer_id = 'cus_Old' WHERE username = 'buyer'");
    stripe.openSessions.cus_Old = ["cs_test_Left"];
    expect((await subscription.createCheckout("buyer")).status).toBe(200);
    const expired = calls.findIndex((c) => c.method === "POST" && c.path === "/v1/checkout/sessions/cs_test_Left/expire");
    expect(expired).toBeGreaterThan(-1);
    expect(expired).toBeLessThan(calls.findIndex((c) => c.method === "POST" && c.path === "/v1/checkout/sessions"));
  });
});

describe("confirming a checkout on the way back from Stripe", () => {
  test("a paid checkout of this account sets it subscribed, with its customer and paid period", async () => {
    stripe.sessions.cs_test_Paid = { id: "cs_test_Paid", mode: "subscription", status: "complete", client_reference_id: "1", customer: "cus_New1", subscription: "sub_New" };
    stripe.subscriptions.sub_New = active("sub_New", "cus_New1", "1");
    const reply = await subscription.confirmCheckout("buyer", "cs_test_Paid");
    expect(reply).toEqual({ status: 200, body: { subscribed: true, ends: PERIOD_END * 1000 } });
    expect(await account("buyer")).toMatchObject({ subscribed: 1, subscription_ends: PERIOD_END * 1000, stripe_customer_id: "cus_New1" });
  });

  test("another account's checkout is refused, and nothing is written", async () => {
    stripe.sessions.cs_test_Theirs = { id: "cs_test_Theirs", mode: "subscription", status: "complete", client_reference_id: "2", customer: "cus_X", subscription: "sub_X" };
    stripe.subscriptions.sub_X = active("sub_X", "cus_X", "2");
    expect((await subscription.confirmCheckout("buyer", "cs_test_Theirs")).status).toBe(403);
    expect(await account("buyer")).toMatchObject({ subscribed: 0, stripe_customer_id: null });
  });

  test("an unfinished checkout leaves the account as it was", async () => {
    stripe.sessions.cs_test_Open = { id: "cs_test_Open", mode: "subscription", status: "open", client_reference_id: "1", customer: null, subscription: null };
    expect((await subscription.confirmCheckout("buyer", "cs_test_Open")).status).toBe(409);
    expect((await account("buyer")).subscribed).toBe(0);
  });

  test("an id that is no checkout's is refused without asking Stripe", async () => {
    expect((await subscription.confirmCheckout("buyer", "../v1/customers")).status).toBe(400);
    expect(calls).toEqual([]);
  });
});

describe("following Stripe without its webhook", () => {
  // A local gateway never hears Stripe's webhook, so a cancel made in Stripe never reached the account: it stayed
  // subscribed. The gateway reads Stripe's own list of events as well, and handles each as the webhook would.
  let clock = Math.floor(Date.now() / 1000);
  const event = (id: string, type: string, object: any) => ({ id, type, created: ++clock, data: { object } });
  const cancelled = (id: string, customer: string, accountId: string) => ({ ...active(id, customer, accountId), status: "canceled" });

  test("a subscription cancelled in Stripe stops counting on the account", async () => {
    await db.unsafe("UPDATE accounts SET subscribed = 1, stripe_customer_id = 'cus_Paid' WHERE username = 'buyer'");
    stripe.subscriptions.sub_Gone = cancelled("sub_Gone", "cus_Paid", "1");
    stripe.events = [event("evt_Gone1", "customer.subscription.deleted", { id: "sub_Gone" })];
    await subscription.pollStripeEvents();
    expect((await account("buyer")).subscribed).toBe(0);
  });

  test("an ended subscription is noted for the realms, which log the player out at once (Log In locked)", async () => {
    await db.unsafe("UPDATE accounts SET subscribed = 1, stripe_customer_id = 'cus_Note' WHERE username = 'buyer'");
    stripe.subscriptions.sub_Note = cancelled("sub_Note", "cus_Note", "1");
    stripe.events = [event("evt_Note1", "customer.subscription.deleted", { id: "sub_Note" })];
    await subscription.pollStripeEvents();
    expect(await db.unsafe("SELECT account_id, subscribed FROM subscription_changes")).toEqual([{ account_id: 1, subscribed: 0 }]);
  });

  test("nothing is noted when the account already was so (a webhook and the read both seeing one change)", async () => {
    stripe.subscriptions.sub_Same = cancelled("sub_Same", "cus_Same", "1");
    stripe.events = [event("evt_Same1", "customer.subscription.deleted", { id: "sub_Same" })];
    await subscription.pollStripeEvents();
    expect(await db.unsafe("SELECT * FROM subscription_changes")).toEqual([]);
  });

  test("only the events the webhook takes are asked for, from where the last read left off", async () => {
    await subscription.pollStripeEvents();
    const asked = calls.filter((c) => c.path === "/v1/events").at(-1)!;
    expect(asked.params.getAll("types[]").sort()).toEqual(["checkout.session.completed", "customer.subscription.created", "customer.subscription.deleted", "customer.subscription.updated"]);
    expect(Number(asked.params.get("created[gte]"))).toBeGreaterThan(0);
  });

  test("an event is handled once: a later read does not apply it again", async () => {
    await db.unsafe("UPDATE accounts SET subscribed = 1, stripe_customer_id = 'cus_Twice' WHERE username = 'buyer'");
    stripe.subscriptions.sub_Twice = cancelled("sub_Twice", "cus_Twice", "1");
    stripe.events = [event("evt_Twice1", "customer.subscription.deleted", { id: "sub_Twice" })];
    await subscription.pollStripeEvents();
    await db.unsafe("UPDATE accounts SET subscribed = 1 WHERE username = 'buyer'");
    await subscription.pollStripeEvents();
    expect((await account("buyer")).subscribed).toBe(1);
  });

  test("events are handled oldest first, so the newest decides", async () => {
    await db.unsafe("UPDATE accounts SET stripe_customer_id = 'cus_Order' WHERE username = 'buyer'");
    // (each handled event asks Stripe for the subscription as it is now: the first is fetched active, the second gone)
    stripe.subscriptions.sub_Order = active("sub_Order", "cus_Order", "1");
    const first = event("evt_Order1", "customer.subscription.updated", { id: "sub_Order" });
    const second = event("evt_Order2", "customer.subscription.deleted", { id: "sub_Order" });
    stripe.events = [first, second];
    const order: string[] = [];
    const realQuery = db.unsafe.bind(db);
    db.unsafe = (sql: string) => {
      if (/^UPDATE accounts SET subscribed/.test(sql)) order.push(sql.includes("subscribed = 1") ? "on" : "off");
      return realQuery(sql);
    };
    const realFetchFake = globalThis.fetch;
    let served = 0;
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).includes("/v1/subscriptions/sub_Order")) {
        served++;
        stripe.subscriptions.sub_Order = served === 1 ? active("sub_Order", "cus_Order", "1") : cancelled("sub_Order", "cus_Order", "1");
      }
      return realFetchFake(input, init);
    }) as typeof fetch;
    try {
      await subscription.pollStripeEvents();
    } finally {
      globalThis.fetch = realFetchFake;
    }
    expect(order).toEqual(["on", "off"]);
    expect((await account("buyer")).subscribed).toBe(0);
  });

  test("the gateway reads the events every minute once it starts", () => {
    const source = readFileSync(join(import.meta.dir, "subscription.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(source).toContain("export const STRIPE_EVENTS_EVERY_MS = 60_000;");
    expect(source).toContain("eventsTimer = setInterval(() => void pollStripeEvents(), STRIPE_EVENTS_EVERY_MS);");
    // (the webhook and the poll share one handler)
    expect(source).toContain("return handleStripeEvent(settings, event);");
  });
});

describe("the gateway and the Manage Profile page", () => {
  const server = readFileSync(join(import.meta.dir, "../webserver/server.ts"), "utf8").replace(/\r\n/g, "\n");
  const page = readFileSync(join(import.meta.dir, "../webserver/public/js/web/manageprofile.ts"), "utf8").replace(/\r\n/g, "\n");

  test("the gateway has a route to confirm a checkout, for a signed-in account", () => {
    expect(server).toContain('"/api/subscription/confirm": {\n    POST: async (req: Request) => handleSubscriptionConfirm(req),');
    expect(server).toContain('"/api/subscription/confirm": routes["/api/subscription/confirm"],');
    expect(server).toMatch(/async function handleSubscriptionConfirm\(req: Request\) \{\s*const auth = await requireAuth\(req\);/);
  });

  test("back from Stripe, the page has the gateway confirm the checkout before it waits on the webhook", () => {
    expect(page).toContain("const sessionId = returned.searchParams.get('session_id');");
    expect(page).toContain("fetch('/api/subscription/confirm', {");
    expect(page.indexOf("fetch('/api/subscription/confirm', {")).toBeLessThan(page.indexOf("for (let attempt = 0; attempt < 10 && !current.subscribed; attempt++)"));
  });
});
