import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { SQL } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sqlWrapper } from "../controllers/sqlescape";

let db: any;

mock.module("../controllers/sqldatabase", () => ({
  default: async (sql: string, values: any[] = []) => db.unsafe(sqlWrapper(sql, values, "sqlite")),
}));

// What the module reads as it loads, and what the settings fall back to.
const kept = { ...process.env };
process.env.DATABASE_ENGINE = "sqlite";
process.env.GATEWAY_GAME_SERVER_SECRET = "shared-test-secret";
process.env.STRIPE_SECRET_KEY = "sk_test_FromTheEnv1";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_FromTheEnv1";
process.env.STRIPE_PRICE_ID = "price_FromTheEnv";

const subscription = await import("./subscription");
const { seal, sealingKey, unseal } = await import("../modules/secretbox");

const KEY = sealingKey("shared-test-secret")!;
const ENV = { secretKey: "sk_test_FromTheEnv1", webhookSecret: "whsec_FromTheEnv1", priceId: "price_FromTheEnv" };
const PANEL = { secretKey: "sk_live_FromThePanel", webhookSecret: "whsec_FromThePanel", priceId: "price_FromThePanel" };

const saveRow = (settings: typeof PANEL, key: Buffer) =>
  db.unsafe(
    sqlWrapper("INSERT OR REPLACE INTO subscription_settings (id, secret_key, webhook_secret, price_id, updated_at, updated_by) VALUES (1, ?, ?, ?, 0, 'ann')", [seal(settings.secretKey, key), seal(settings.webhookSecret, key), settings.priceId], "sqlite")
  );

beforeEach(async () => {
  db = new SQL({ adapter: "sqlite", filename: ":memory:" });
  await db.unsafe("CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, role INTEGER DEFAULT 0, guest_mode INTEGER DEFAULT 0)");
  expect(await subscription.ensureSubscriptionSchema()).toBe(true);
  await subscription.loadSavedSettings();
});

afterAll(() => {
  for (const name of ["DATABASE_ENGINE", "GATEWAY_GAME_SERVER_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"]) {
    if (kept[name] === undefined) delete process.env[name];
    else process.env[name] = kept[name];
  }
});

describe("the Stripe settings saved from the control panel", () => {
  test("are used in place of the environment's once read, and the environment's again once removed", async () => {
    expect(subscription.activeStripeSettings()).toEqual(ENV);
    await saveRow(PANEL, KEY);
    expect(await subscription.loadSavedSettings()).toBe(true);
    expect(subscription.activeStripeSettings()).toEqual(PANEL);
    // read again with nothing changed: nothing to tell
    expect(await subscription.loadSavedSettings()).toBe(false);
    await db.unsafe("DELETE FROM subscription_settings");
    expect(await subscription.loadSavedSettings()).toBe(true);
    expect(subscription.activeStripeSettings()).toEqual(ENV);
  });

  test("sealed with another key: the environment's are used", async () => {
    await saveRow(PANEL, sealingKey("another secret")!);
    await subscription.loadSavedSettings();
    expect(subscription.activeStripeSettings()).toEqual(ENV);
  });

  test("a row opens only whole, with the right key", () => {
    const row = { secret_key: seal(PANEL.secretKey, KEY), webhook_secret: seal(PANEL.webhookSecret, KEY), price_id: PANEL.priceId };
    expect(subscription.settingsFromRow(row, KEY)).toEqual(PANEL);
    expect(subscription.settingsFromRow(row, null)).toBeNull();
    expect(subscription.settingsFromRow({ ...row, price_id: "" }, KEY)).toBeNull();
    expect(subscription.settingsFromRow({ ...row, webhook_secret: "plain" }, KEY)).toBeNull();
    expect(subscription.settingsFromRow(null, KEY)).toBeNull();
  });

  test("open what the engine sealed: the value the engine's test seals", () => {
    // src/tests/subscription-editing.test.ts in the engine seals this very string
    expect(unseal("v1:BwcHBwcHBwcHBwcH:yxw1I2V9P9fTx1VqbH/Qtg==:xvHUXnPFvpYw2PYtPiniiGw=", KEY)).toBe("sk_test_51Example");
  });

  test("every use of the settings goes through the ones in use, and they are read again every 15 seconds", () => {
    const source = readFileSync(join(import.meta.dir, "subscription.ts"), "utf8");
    const uses = source.match(/\bstripeSettings\(\)/g) ?? [];
    // the one inside activeStripeSettings, as the fallback
    expect(uses.length).toBe(1);
    expect(source).toContain("return saved ?? stripeSettings();");
    expect(subscription.SAVED_SETTINGS_EVERY_MS).toBe(15_000);
    const start = source.slice(source.indexOf("export async function startSubscriptions"));
    expect(start).toContain("setInterval(");
    expect(start).toContain("await syncSubscriptionStatus();");
  });
});
