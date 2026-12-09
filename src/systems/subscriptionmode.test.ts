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
process.env.DATABASE_ENGINE = "sqlite";
process.env.GATEWAY_GAME_SERVER_SECRET = "shared-test-secret";
process.env.STRIPE_SECRET_KEY = "sk_test_FromTheEnv1";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_FromTheEnv1";
process.env.STRIPE_PRICE_ID = "price_FromTheEnv";

const subscription = await import("./subscription");

const ACCOUNTS = "CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, role INTEGER DEFAULT 0, guest_mode INTEGER DEFAULT 0)";
const switchTo = (on: boolean) => db.unsafe(`UPDATE subscription_status SET active = ${on ? 1 : 0} WHERE id = 1`);

beforeEach(async () => {
  db = new SQL({ adapter: "sqlite", filename: ":memory:" });
  await db.unsafe(ACCOUNTS);
  expect(await subscription.ensureSubscriptionSchema()).toBe(true);
  await subscription.loadSavedSettings();
  // Stripe is set up (the environment's keys): the Gateway writes the status as it does at start.
  await subscription.syncSubscriptionStatus();
  await db.unsafe("INSERT INTO accounts (username) VALUES ('free'), ('paid')");
  await db.unsafe("UPDATE accounts SET subscribed = 1, subscription_ends = 99999999999999 WHERE username = 'paid'");
  await db.unsafe("INSERT INTO subscription_locks (name) VALUES ('login')");
});

afterAll(() => {
  for (const name of ["DATABASE_ENGINE", "GATEWAY_GAME_SERVER_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"]) {
    if (kept[name] === undefined) delete process.env[name];
    else process.env[name] = kept[name];
  }
});

describe("subscription mode, switched in the control panel apart from the Stripe settings", () => {
  test("a status table from before the switch gets it, switched on", async () => {
    db = new SQL({ adapter: "sqlite", filename: ":memory:" });
    await db.unsafe(ACCOUNTS);
    await db.unsafe("CREATE TABLE subscription_status (id INTEGER NOT NULL PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)");
    await db.unsafe("INSERT INTO subscription_status (id, enabled, updated_at) VALUES (1, 1, 0)");
    expect(await subscription.ensureSubscriptionSchema()).toBe(true);
    expect(await db.unsafe("SELECT enabled, active FROM subscription_status WHERE id = 1")).toEqual([{ enabled: 1, active: 1 }]);
  });

  test("the Gateway writing whether Stripe is set up leaves the switch alone", async () => {
    await switchTo(false);
    await subscription.syncSubscriptionStatus();
    expect(await db.unsafe("SELECT enabled, active FROM subscription_status WHERE id = 1")).toEqual([{ enabled: 1, active: 0 }]);
  });

  test("switched on, a player who is not subscribed is locked out at login", async () => {
    expect(await subscription.getSubscriptionInfo("free")).toMatchObject({ enabled: true, active: true, subscribed: false, loginLocked: true });
  });

  test("switched off, nobody is locked out at login, and the page is told", async () => {
    await switchTo(false);
    expect(await subscription.getSubscriptionInfo("free")).toMatchObject({ enabled: true, active: false, subscribed: false, loginLocked: false });
    // A player already subscribed is still told so, to manage (cancel) it.
    expect(await subscription.getSubscriptionInfo("paid")).toMatchObject({ enabled: true, active: false, subscribed: true });
  });

  test("switched off, no new subscription is started", async () => {
    await switchTo(false);
    const reply = await subscription.createCheckout("free");
    expect(reply.status).toBe(409);
    expect(String((reply.body as any).message)).toContain("switched off");
  });
});

describe("the Manage Profile page", () => {
  const page = readFileSync(join(import.meta.dir, "../webserver/public/js/web/manageprofile.ts"), "utf8").replace(/\r\n/g, "\n");

  test("shows the subscription part to a subscriber while switched off, so they can manage it", () => {
    expect(page).toContain("document.getElementById('subscription-grid')!.classList.toggle('hidden', !info.enabled || info.guest || (!info.active && !info.subscribed));");
  });

  test("offers no Subscribe button while switched off", () => {
    expect(page).toContain("document.getElementById('subscribe-btn')!.classList.toggle('hidden', info.subscribed || !info.active);");
    expect(page).toContain("document.getElementById('manage-subscription-btn')!.classList.toggle('hidden', !info.subscribed);");
  });
});

describe("the control panel's Subscriptions card", () => {
  const panel = readFileSync(join(import.meta.dir, "../webserver/public/js/core/controlpanelbridge.ts"), "utf8").replace(/\r\n/g, "\n");
  const card = panel.slice(panel.indexOf('const subscriptions = this.card(right, "Subscriptions"'), panel.indexOf("// The Stripe keys players pay through, for whoever may change them."));

  test("has a subscription mode switch of its own, above the locks", () => {
    expect(card).toContain('const modeKey = "server.subscription.mode";');
    expect(card).toContain('this.act("server.subscription.mode", { on: !s.active }, { key: subscriptionOrigin, fk: modeKey })');
    expect(card.indexOf('this.row(rows, "Subscription mode"')).toBeGreaterThan(-1);
    expect(card.indexOf('this.row(rows, "Subscription mode"')).toBeLessThan(card.indexOf("for (const option of s.options)"));
  });

  test("the switch is off limits while Stripe is not set up, and the panel names the action", () => {
    expect(card).toContain('if (!s.enabled) forbid(mode, "Stripe is not set up.");');
    expect(panel).toContain('"server.subscription.mode": "Switch subscription mode"');
  });
});
