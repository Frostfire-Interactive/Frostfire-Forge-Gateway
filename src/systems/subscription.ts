import query from "../controllers/sqldatabase";
import log from "../modules/logger";
import { encodeForm, stripeSettings, subscriptionToAccountState, verifyStripeSignature, type AccountSubscription, type StripeSettings } from "../modules/stripe";
import { sealingKey, unseal } from "../modules/secretbox";

const sqlite = (process.env.DATABASE_ENGINE || "mysql") === "sqlite";

/** True once the columns and tables exist. While false the feature is off: nobody is locked, nothing is charged. */
let ready = false;

const COLUMNS = [
  { name: "subscribed", mysql: "INT NOT NULL DEFAULT 0", sqlite: "INTEGER NOT NULL DEFAULT 0" },
  { name: "stripe_customer_id", mysql: "VARCHAR(64) DEFAULT NULL", sqlite: "TEXT DEFAULT NULL" },
  { name: "subscription_ends", mysql: "BIGINT DEFAULT NULL", sqlite: "INTEGER DEFAULT NULL" },
];

async function hasColumn(name: string, table = "accounts"): Promise<boolean> {
  if (sqlite) {
    const rows = await query<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", [table]);
    return String(rows[0]?.sql || "").includes(name);
  }
  const rows = await query<{ count: number }>(
    "SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    [table, name]
  );
  return Number(rows[0]?.count) > 0;
}

export async function ensureSubscriptionSchema(): Promise<boolean> {
  ready = false;
  try {
    for (const column of COLUMNS) {
      if (await hasColumn(column.name)) continue;
      try {
        await query(`ALTER TABLE accounts ADD COLUMN ${column.name} ${sqlite ? column.sqlite : column.mysql}`);
      } catch {
        // Another process may have added it in the same moment: only a column still missing is an error.
        if (!(await hasColumn(column.name))) throw new Error(`the accounts column ${column.name} could not be added`);
      }
    }
    await query("CREATE TABLE IF NOT EXISTS subscription_locks (name " + (sqlite ? "TEXT" : "VARCHAR(64)") + " NOT NULL PRIMARY KEY)");
    await query(
      "CREATE TABLE IF NOT EXISTS subscription_status (id " + (sqlite ? "INTEGER" : "INT") + " NOT NULL PRIMARY KEY, enabled " +
        (sqlite ? "INTEGER" : "INT") + " NOT NULL DEFAULT 0, active " + (sqlite ? "INTEGER" : "INT") + " NOT NULL DEFAULT 1, updated_at " +
        (sqlite ? "INTEGER" : "BIGINT") + " NOT NULL DEFAULT 0)"
    );
    // The control panel's subscription mode switch (the engine writes it): on a table made before it, on.
    if (!(await hasColumn("active", "subscription_status"))) {
      try {
        await query("ALTER TABLE subscription_status ADD COLUMN active " + (sqlite ? "INTEGER" : "INT") + " NOT NULL DEFAULT 1");
      } catch {
        if (!(await hasColumn("active", "subscription_status"))) throw new Error("the subscription_status column active could not be added");
      }
    }
    // The Stripe settings saved from the in-game control panel (the engine writes them), as the engine declares it.
    await query(
      sqlite
        ? "CREATE TABLE IF NOT EXISTS subscription_settings (id INTEGER NOT NULL PRIMARY KEY, secret_key TEXT NOT NULL, webhook_secret TEXT NOT NULL, price_id TEXT NOT NULL, updated_at INTEGER NOT NULL DEFAULT 0, updated_by TEXT DEFAULT NULL)"
        : "CREATE TABLE IF NOT EXISTS subscription_settings (id INT NOT NULL PRIMARY KEY, secret_key TEXT NOT NULL, webhook_secret TEXT NOT NULL, price_id VARCHAR(255) NOT NULL, updated_at BIGINT NOT NULL DEFAULT 0, updated_by VARCHAR(255) DEFAULT NULL)"
    );
    // Each change of an account's subscription, for the realms to apply to the player online (noteChange), as the engine declares it.
    await query(
      sqlite
        ? "CREATE TABLE IF NOT EXISTS subscription_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, subscribed INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0)"
        : "CREATE TABLE IF NOT EXISTS subscription_changes (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, account_id INT NOT NULL, subscribed INT NOT NULL, created_at BIGINT NOT NULL DEFAULT 0, INDEX (created_at))"
    );
    ready = true;
  } catch (error: any) {
    log.warn(`The subscription columns and tables could not be added (${error?.message || error}). Subscriptions stay off.`);
  }
  return ready;
}

/** Writes subscription_status: enabled when the schema is ready and all three Stripe settings are set, else off. */
export async function syncSubscriptionStatus(): Promise<void> {
  try {
    if (!ready) {
      // Whatever an earlier run left in the row must not lock anyone while the feature is off.
      try {
        await query("UPDATE subscription_status SET enabled = 0, updated_at = ? WHERE id = 1", [Date.now()]);
      } catch {
        // No table, nothing to turn off.
      }
      return;
    }
    const enabled = activeStripeSettings() ? 1 : 0;
    await query("INSERT IGNORE INTO subscription_status (id, enabled, updated_at) VALUES (1, 0, 0)");
    await query("UPDATE subscription_status SET enabled = ?, updated_at = ? WHERE id = 1", [enabled, Date.now()]);
    log.info(`Player subscriptions are ${enabled ? "on" : "off"}`);
  } catch (error: any) {
    ready = false;
    log.warn(`The subscription status could not be written (${error?.message || error}). Subscriptions stay off.`);
  }
}

// ------------------------------------------------- settings from the panel

/** The Stripe settings saved from the control panel, as last read: null for none (or none that could be opened). */
let saved: StripeSettings | null = null;
/** How often the saved settings are read again: a save from the panel is used within this, without a restart. */
export const SAVED_SETTINGS_EVERY_MS = 15_000;
let unreadableWarned = false;

/** The settings a row of subscription_settings holds, opened with `key`; null when there is none or it cannot be opened. */
export function settingsFromRow(row: { secret_key?: unknown; webhook_secret?: unknown; price_id?: unknown } | null | undefined, key: Buffer | null): StripeSettings | null {
  if (!row || !key) return null;
  const secretKey = unseal(row.secret_key, key);
  const webhookSecret = unseal(row.webhook_secret, key);
  const priceId = typeof row.price_id === "string" ? row.price_id.trim() : "";
  return secretKey && webhookSecret && priceId ? { secretKey, webhookSecret, priceId } : null;
}

/** The settings in use: the ones saved from the control panel, else the STRIPE_ settings of the environment. */
export function activeStripeSettings(): StripeSettings | null {
  return saved ?? stripeSettings();
}

const sameSettings = (a: StripeSettings | null, b: StripeSettings | null): boolean =>
  a === b || (!!a && !!b && a.secretKey === b.secretKey && a.webhookSecret === b.webhookSecret && a.priceId === b.priceId);

/** Reads the saved settings again. True when what is in use changed. */
export async function loadSavedSettings(): Promise<boolean> {
  if (!ready) return false;
  const before = activeStripeSettings();
  try {
    const rows = await query<{ secret_key: string; webhook_secret: string; price_id: string }>(
      "SELECT secret_key, webhook_secret, price_id FROM subscription_settings WHERE id = 1"
    );
    const row = rows[0] || null;
    saved = settingsFromRow(row, sealingKey());
    if (row && !saved && !unreadableWarned) {
      unreadableWarned = true;
      log.warn("The Stripe settings saved from the control panel could not be opened (GATEWAY_GAME_SERVER_SECRET differs from the engine's?), so the STRIPE_ settings are used.");
    }
    if (saved) unreadableWarned = false;
  } catch (error: any) {
    // Kept as they were: a failed read is no reason to switch payments off.
    log.warn(`The saved Stripe settings could not be read (${error?.message || error}).`);
    return false;
  }
  return !sameSettings(before, activeStripeSettings());
}

let savedTimer: ReturnType<typeof setInterval> | null = null;

/** The start-time step: schema, the saved settings, then status; then the saved settings read again every 15 seconds. */
export async function startSubscriptions(): Promise<void> {
  await ensureSubscriptionSchema();
  await loadSavedSettings();
  await syncSubscriptionStatus();
  if (savedTimer) clearInterval(savedTimer);
  savedTimer = setInterval(async () => {
    if (await loadSavedSettings()) {
      log.info(saved ? "The Stripe settings saved from the control panel are now in use." : "The Stripe settings of the environment are in use again.");
      await syncSubscriptionStatus();
    }
  }, SAVED_SETTINGS_EVERY_MS);
  // Stripe's events read as well as heard by the webhook, which a local gateway never hears (pollStripeEvents).
  if (eventsTimer) clearInterval(eventsTimer);
  eventsTimer = setInterval(() => void pollStripeEvents(), STRIPE_EVENTS_EVERY_MS);
  void pollStripeEvents();
}

// ---------------------------------------------------------------- stripe

class StripeError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function stripeCall(settings: StripeSettings, method: "GET" | "POST", path: string, params?: Record<string, string | number>): Promise<any> {
  const form = params ? encodeForm(params) : "";
  const get = method === "GET";
  const where = path.split("?")[0];
  let response: Response;
  try {
    response = await fetch(`https://api.stripe.com${path}${get && form ? `${path.includes("?") ? "&" : "?"}${form}` : ""}`, {
      method,
      headers: get
        ? { Authorization: `Bearer ${settings.secretKey}` }
        : { Authorization: `Bearer ${settings.secretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: get ? undefined : form,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new StripeError(0, `Stripe ${method} ${where} could not be reached`);
  }
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    // An answer that is not JSON is judged by its status alone.
  }
  if (!response.ok) {
    throw new StripeError(response.status, `Stripe ${method} ${where} answered ${response.status} ${body?.error?.type ?? ""} ${body?.error?.code ?? ""}`.trim());
  }
  return body;
}

/** A subscription by id, or null when Stripe does not know it. */
async function fetchSubscription(settings: StripeSettings, id: string): Promise<any | null> {
  if (!/^sub_[A-Za-z0-9]+$/.test(id)) return null;
  try {
    return await stripeCall(settings, "GET", `/v1/subscriptions/${id}`);
  } catch (error) {
    if (error instanceof StripeError && error.status === 404) return null;
    throw error;
  }
}

// --------------------------------------------------------------- accounts

type AccountRow = {
  id: number;
  role: number;
  guest_mode: number;
  subscribed: number;
  subscription_ends: number | string | null;
  stripe_customer_id: string | null;
};

async function loadAccount(username: string): Promise<AccountRow | null> {
  const rows = await query<AccountRow>(
    "SELECT id, role, guest_mode, subscribed, subscription_ends, stripe_customer_id FROM accounts WHERE username = ?",
    [username.toLowerCase()]
  );
  return rows[0] || null;
}

function isGuest(username: string, row: AccountRow): boolean {
  return Number(row.guest_mode) === 1 || username.toLowerCase().startsWith("guest_");
}

/** How long a noted change is kept: the realms read the list every few seconds. */
const CHANGES_KEPT_MS = 24 * 60 * 60 * 1000;

async function applyToAccount(accountId: string | number, subscribed: boolean, endsMs: number | null, customerId: string | null): Promise<void> {
  const before = await query<{ subscribed: number }>("SELECT subscribed FROM accounts WHERE id = ?", [Number(accountId)]);
  const flips = before.length > 0 && (Number(before[0].subscribed) === 1) !== subscribed;
  await query(
    "UPDATE accounts SET subscribed = ?, subscription_ends = COALESCE(?, subscription_ends), stripe_customer_id = COALESCE(?, stripe_customer_id) WHERE id = ?",
    [subscribed ? 1 : 0, endsMs, customerId, Number(accountId)]
  );
  if (flips) await noteChange(Number(accountId), subscribed);
}

/**
 * Notes a subscription that began or ended, for the realms: each reads the list every few seconds and applies it to
 * the player online (told, and logged out when Log In is locked), instead of only at its next save.
 */
async function noteChange(accountId: number, subscribed: boolean): Promise<void> {
  const now = Date.now();
  try {
    await query("INSERT INTO subscription_changes (account_id, subscribed, created_at) VALUES (?, ?, ?)", [accountId, subscribed ? 1 : 0, now]);
    await query("DELETE FROM subscription_changes WHERE created_at < ?", [now - CHANGES_KEPT_MS]);
    log.info(`The subscription of account ${accountId} ${subscribed ? "began" : "ended"}`);
  } catch (error: any) {
    // The realms still read it at their next save.
    log.warn(`A subscription change could not be noted for the realms: ${error?.message || "unknown error"}`);
  }
}

/** The site's own address, with scheme, as the rest of the Gateway builds it from DOMAIN. */
function siteUrl(): string {
  let domain = (process.env.DOMAIN || "").trim().replace(/\/+$/, "");
  if (!domain) return "";
  if (!/^https?:\/\//i.test(domain)) domain = `${process.env.HTTP_USE_SSL === "true" ? "https" : "http"}://${domain}`;
  return domain;
}

// An account whose paid period ended this long ago and still says subscribed has missed a webhook.
const STALE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
const RETRY_STALE_AFTER_MS = 5 * 60 * 1000;
const staleTried = new Map<number, number>();

/** Asks Stripe what the customer has now and sets the account from it. Returns the new state, or null when Stripe could not be asked. */
async function refreshFromStripe(row: AccountRow): Promise<{ subscribed: boolean; ends: number | null } | null> {
  const settings = activeStripeSettings();
  if (!settings || !row.stripe_customer_id) return null;
  const tried = staleTried.get(row.id) || 0;
  if (Date.now() - tried < RETRY_STALE_AFTER_MS) return null;
  staleTried.set(row.id, Date.now());
  try {
    const list = await stripeCall(settings, "GET", "/v1/subscriptions", { customer: row.stripe_customer_id, status: "all", limit: 10 });
    const found: any[] = Array.isArray(list?.data) ? list.data : [];
    const states = found.map(subscriptionToAccountState);
    const best = states.find((state) => state.subscribed) || states[0];
    const subscribed = !!best?.subscribed;
    const ends = best?.endsMs ?? null;
    await applyToAccount(row.id, subscribed, ends, null);
    return { subscribed, ends: ends ?? (row.subscription_ends === null ? null : Number(row.subscription_ends)) };
  } catch (error: any) {
    log.warn(`Could not refresh a subscription from Stripe: ${error?.message || "unknown error"}`);
    return null;
  }
}

/** Whether an admin left subscription mode on in the control panel (on unless switched off). */
async function modeIsOn(): Promise<boolean> {
  const status = await query<{ active: number }>("SELECT active FROM subscription_status WHERE id = 1");
  return Number(status[0]?.active ?? 1) !== 0;
}

async function loginIsLocked(): Promise<boolean> {
  const status = await query<{ enabled: number; active: number }>("SELECT enabled, active FROM subscription_status WHERE id = 1");
  if (Number(status[0]?.enabled) !== 1 || Number(status[0]?.active ?? 1) === 0) return false;
  const lock = await query<{ name: string }>("SELECT name FROM subscription_locks WHERE name = 'login'");
  return lock.length > 0;
}

export type SubscriptionInfo = {
  /** Stripe is set up. */
  enabled: boolean;
  /** Subscription mode is on (control panel): off, nobody is locked and no subscription can be started. */
  active: boolean;
  subscribed: boolean;
  /** End of the paid period, milliseconds. */
  ends: number | null;
  /** True when this account would be refused at login: not subscribed, not an admin, and the Log In lock is on. */
  loginLocked: boolean;
  guest: boolean;
};

const OFF: SubscriptionInfo = { enabled: false, active: false, subscribed: false, ends: null, loginLocked: false, guest: false };

export async function getSubscriptionInfo(username: string): Promise<SubscriptionInfo> {
  if (!ready || !activeStripeSettings()) return OFF;
  try {
    const row = await loadAccount(username);
    if (!row) return OFF;
    const guest = isGuest(username, row);
    let subscribed = Number(row.subscribed) === 1;
    let ends = row.subscription_ends === null || row.subscription_ends === undefined ? null : Number(row.subscription_ends);
    if (subscribed && !guest && ends !== null && ends < Date.now() - STALE_AFTER_MS) {
      const fixed = await refreshFromStripe(row);
      if (fixed) {
        subscribed = fixed.subscribed;
        ends = fixed.ends;
      }
    }
    const loginLocked = Number(row.role) !== 1 && (guest || !subscribed) && (await loginIsLocked());
    return { enabled: true, active: await modeIsOn(), subscribed, ends, loginLocked, guest };
  } catch (error: any) {
    log.warn(`Could not read a subscription: ${error?.message || "unknown error"}`);
    return OFF;
  }
}

// ----------------------------------------------------------------- routes

export type Reply = { status: number; body: Record<string, unknown> };

const NEEDS_ACCOUNT: Reply = { status: 403, body: { message: "Create an account to subscribe." } };
const UNAVAILABLE: Reply = { status: 400, body: { message: "Subscriptions are not available." } };
const SWITCHED_OFF: Reply = { status: 409, body: { message: "Subscriptions are switched off on this game for now." } };

const ALREADY: Reply = { status: 400, body: { message: "You are already subscribed." } };

/** The account's Stripe customer, made now (and kept on the account) when it has none, so every checkout of it shares one. */
async function customerFor(settings: StripeSettings, row: AccountRow): Promise<string> {
  if (row.stripe_customer_id) return row.stripe_customer_id;
  const customer = await stripeCall(settings, "POST", "/v1/customers", { "metadata[account_id]": String(row.id) });
  const id = idOf(customer);
  if (!/^cus_[A-Za-z0-9]+$/.test(id)) throw new StripeError(502, "Stripe POST /v1/customers gave no customer");
  await query("UPDATE accounts SET stripe_customer_id = ? WHERE id = ?", [id, row.id]);
  return id;
}

/**
 * A subscription Stripe already has for the account that it still pays for, or null. Asked by its customer, and by
 * the account in a subscription's metadata, for one made before the account kept its customer (a webhook that never
 * came). That second ask is a search Stripe may not offer everywhere: not knowing is not a refusal.
 */
async function paidSubscription(settings: StripeSettings, row: AccountRow, customerId: string): Promise<AccountSubscription | null> {
  const list = await stripeCall(settings, "GET", "/v1/subscriptions", { customer: customerId, status: "all", limit: 10 });
  const owned = (Array.isArray(list?.data) ? list.data : []).map(subscriptionToAccountState).find((state: AccountSubscription) => state.subscribed);
  if (owned) return owned;
  try {
    const found = await stripeCall(settings, "GET", "/v1/subscriptions/search", { query: `metadata['account_id']:'${row.id}' AND status:'active'`, limit: 10 });
    return (Array.isArray(found?.data) ? found.data : []).map(subscriptionToAccountState).find((state: AccountSubscription) => state.subscribed) ?? null;
  } catch (error: any) {
    log.debug(`Stripe's subscription search could not be used: ${error?.message || "unknown error"}`);
    return null;
  }
}

/** Closes the customer's checkouts still open (another tab, an earlier click), so only the new one can be paid. */
async function closeOpenCheckouts(settings: StripeSettings, customerId: string): Promise<void> {
  const open = await stripeCall(settings, "GET", "/v1/checkout/sessions", { customer: customerId, status: "open", limit: 10 });
  for (const session of Array.isArray(open?.data) ? open.data : []) {
    const id = idOf(session);
    if (/^cs_[A-Za-z0-9_]+$/.test(id)) await stripeCall(settings, "POST", `/v1/checkout/sessions/${id}/expire`);
  }
}

/** Starts a Stripe Checkout for the account, unless Stripe says it already pays. */
export async function createCheckout(username: string): Promise<Reply> {
  const settings = activeStripeSettings();
  if (!ready || !settings) return UNAVAILABLE;
  // (the billing portal stays open while switched off: a subscriber can still cancel)
  if (!(await modeIsOn())) return SWITCHED_OFF;
  const base = siteUrl();
  if (!base) return UNAVAILABLE;
  try {
    const row = await loadAccount(username);
    if (!row) return { status: 404, body: { message: "Account not found." } };
    if (isGuest(username, row)) return NEEDS_ACCOUNT;
    if (Number(row.subscribed) === 1) return ALREADY;

    // The account may pay already without knowing it (the webhook never reached the gateway): Stripe is asked first.
    const customerId = await customerFor(settings, row);
    const paid = await paidSubscription(settings, row, customerId);
    if (paid) {
      await applyToAccount(row.id, true, paid.endsMs, paid.customerId || customerId);
      return ALREADY;
    }
    await closeOpenCheckouts(settings, customerId);

    const params: Record<string, string | number> = {
      mode: "subscription",
      customer: customerId,
      "line_items[0][price]": settings.priceId,
      "line_items[0][quantity]": 1,
      client_reference_id: String(row.id),
      "subscription_data[metadata][account_id]": String(row.id),
      // (Stripe puts the checkout's id in place of the braces, for the page to have it confirmed: see confirmCheckout)
      success_url: `${base}/manage-profile?subscription=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/manage-profile?subscription=cancel`,
    };
    const session = await stripeCall(settings, "POST", "/v1/checkout/sessions", params);
    if (typeof session?.url !== "string" || !session.url.startsWith("https://")) throw new StripeError(502, "Stripe POST /v1/checkout/sessions gave no address");
    return { status: 200, body: { url: session.url } };
  } catch (error: any) {
    log.warn(`Could not start a checkout: ${error?.message || "unknown error"}`);
    return { status: 502, body: { message: "Could not reach the payment page." } };
  }
}

/**
 * Back from Stripe with a checkout's id: asks Stripe about it and sets the account from it, so a subscription is
 * recorded even when the webhook does not reach the gateway (a local gateway, a webhook not set up). Only the
 * account's own checkout counts.
 */
export async function confirmCheckout(username: string, sessionId: string): Promise<Reply> {
  const settings = activeStripeSettings();
  if (!ready || !settings) return UNAVAILABLE;
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return { status: 400, body: { message: "That is not a checkout." } };
  try {
    const row = await loadAccount(username);
    if (!row) return { status: 404, body: { message: "Account not found." } };
    const session = await stripeCall(settings, "GET", `/v1/checkout/sessions/${sessionId}`);
    if (String(session?.client_reference_id ?? "") !== String(row.id)) return { status: 403, body: { message: "That checkout is not yours." } };
    if (session?.mode !== "subscription" || session?.status !== "complete") return { status: 409, body: { message: "That checkout was not finished." } };
    const subscription = await fetchSubscription(settings, idOf(session.subscription));
    if (!subscription) return { status: 409, body: { message: "That checkout was not finished." } };
    const state = subscriptionToAccountState(subscription);
    await applyToAccount(row.id, state.subscribed, state.endsMs, idOf(session.customer) || state.customerId);
    return { status: 200, body: { subscribed: state.subscribed, ends: state.endsMs } };
  } catch (error: any) {
    if (error instanceof StripeError && error.status === 404) return { status: 404, body: { message: "That checkout was not found." } };
    log.warn(`Could not confirm a checkout: ${error?.message || "unknown error"}`);
    return { status: 502, body: { message: "Could not reach the payment service." } };
  }
}

/** Opens the Stripe billing portal for the account's customer. */
export async function createPortal(username: string): Promise<Reply> {
  const settings = activeStripeSettings();
  if (!ready || !settings) return UNAVAILABLE;
  const base = siteUrl();
  if (!base) return UNAVAILABLE;
  try {
    const row = await loadAccount(username);
    if (!row) return { status: 404, body: { message: "Account not found." } };
    if (isGuest(username, row)) return NEEDS_ACCOUNT;
    if (!row.stripe_customer_id) return { status: 400, body: { message: "There is no subscription to manage." } };

    const session = await stripeCall(settings, "POST", "/v1/billing_portal/sessions", {
      customer: row.stripe_customer_id,
      return_url: `${base}/manage-profile`,
    });
    if (typeof session?.url !== "string" || !session.url.startsWith("https://")) throw new StripeError(502, "Stripe POST /v1/billing_portal/sessions gave no address");
    return { status: 200, body: { url: session.url } };
  } catch (error: any) {
    log.warn(`Could not open the billing portal: ${error?.message || "unknown error"}`);
    return { status: 502, body: { message: "Could not reach the billing page." } };
  }
}

// ---------------------------------------------------------------- webhook

const WEBHOOK_MAX_BODY = 1024 * 1024;
const OK: Reply = { status: 200, body: { received: true } };

function idOf(value: any): string {
  return typeof value === "string" ? value : typeof value?.id === "string" ? value.id : "";
}

export async function processStripeWebhook(raw: string, signature: string | null): Promise<Reply> {
  const settings = activeStripeSettings();
  if (!ready || !settings) return { status: 404, body: { message: "Not found" } };
  if (raw.length > WEBHOOK_MAX_BODY) return { status: 413, body: { message: "Too large" } };

  const checked = verifyStripeSignature(raw, signature, settings.webhookSecret);
  if (!checked.ok) {
    log.warn(`A Stripe webhook was refused (${checked.reason})`);
    return { status: 400, body: { message: "Invalid signature" } };
  }

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return { status: 400, body: { message: "Invalid body" } };
  }
  return handleStripeEvent(settings, event);
}

/** One Stripe event, heard by the webhook or read from Stripe's list (pollStripeEvents): sets the account it is about. */
async function handleStripeEvent(settings: StripeSettings, event: any): Promise<Reply> {
  const type = typeof event?.type === "string" ? event.type : "";
  const object = event?.data?.object;

  try {
    if (type === "checkout.session.completed") {
      if (object?.mode !== "subscription") return OK;
      const subscription = await fetchSubscription(settings, idOf(object.subscription));
      if (!subscription) return OK;
      const state = subscriptionToAccountState(subscription);
      const reference = String(object.client_reference_id ?? "");
      const accountId = /^\d{1,12}$/.test(reference) ? reference : state.accountId;
      if (!accountId) {
        log.warn("A completed checkout carried no account");
        return OK;
      }
      await applyToAccount(accountId, state.subscribed, state.endsMs, idOf(object.customer) || state.customerId);
      return OK;
    }

    if (type === "customer.subscription.created" || type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
      const subscription = (await fetchSubscription(settings, idOf(object))) || object;
      const state = subscriptionToAccountState(subscription);
      let accountId = state.accountId;
      if (!accountId && state.customerId) {
        const rows = await query<{ id: number }>("SELECT id FROM accounts WHERE stripe_customer_id = ?", [state.customerId]);
        if (rows[0]) accountId = String(rows[0].id);
      }
      if (!accountId) {
        log.warn("A subscription event matched no account");
        return OK;
      }
      await applyToAccount(accountId, state.subscribed, state.endsMs, state.customerId);
      return OK;
    }
  } catch (error: any) {
    // Stripe sends the event again when it is answered with an error.
    log.error(`A Stripe webhook could not be handled: ${error?.message || "unknown error"}`);
    return { status: 500, body: { message: "Try again" } };
  }

  return OK;
}

// ----------------------------------------------------------------- events

/**
 * How often Stripe's list of events is read. The webhook tells the gateway of a renewal, a cancel or a failed payment
 * at once, but only where Stripe can reach it: a local gateway never hears it. Read here too, every event counts all
 * the same, and once: one heard by the webhook as well only sets the account to what it already is.
 */
export const STRIPE_EVENTS_EVERY_MS = 60_000;
const EVENT_TYPES = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];
/** At start, how far back events are read: changes made while the gateway was down (Stripe keeps them 30 days). */
const EVENTS_LOOK_BACK_S = 24 * 60 * 60;
const EVENT_PAGES = 10;
const HANDLED_KEPT = 2000;

let eventsTimer: ReturnType<typeof setInterval> | null = null;
/** Where the next read starts, in Stripe's seconds: the newest event read so far (null: not read yet). */
let eventsFrom: number | null = null;
/** Events handled already, by id: a read starts at the newest event's second, so it lists that one again. */
const handledEvents = new Set<string>();
let reading = false;

/** Reads the events since the last read and handles each, oldest first, as the webhook would. */
export async function pollStripeEvents(): Promise<void> {
  const settings = activeStripeSettings();
  if (!ready || !settings || reading) return;
  reading = true;
  try {
    const from = eventsFrom ?? Math.floor(Date.now() / 1000) - EVENTS_LOOK_BACK_S;
    const types = EVENT_TYPES.map((type) => `types[]=${encodeURIComponent(type)}`).join("&");
    const found: any[] = [];
    let after = "";
    for (let page = 0; page < EVENT_PAGES; page++) {
      const params: Record<string, string | number> = { "created[gte]": from, limit: 100 };
      if (after) params.starting_after = after;
      const list = await stripeCall(settings, "GET", `/v1/events?${types}`, params);
      const data: any[] = Array.isArray(list?.data) ? list.data : [];
      found.push(...data);
      if (!list?.has_more || data.length === 0) break;
      after = idOf(data[data.length - 1]);
    }
    // (Stripe lists the newest first: the newest decides, so it is handled last)
    found.sort((a, b) => Number(a?.created) - Number(b?.created));
    let newest = from;
    for (const event of found) {
      const id = idOf(event);
      const created = Number(event?.created) || from;
      if (!id || handledEvents.has(id)) {
        newest = Math.max(newest, created);
        continue;
      }
      const reply = await handleStripeEvent(settings, event);
      // Not handled (the database, Stripe): read again from it next time.
      if (reply.status >= 500) {
        eventsFrom = Math.min(newest, created);
        return;
      }
      handledEvents.add(id);
      if (handledEvents.size > HANDLED_KEPT) handledEvents.delete(handledEvents.values().next().value as string);
      newest = Math.max(newest, created);
    }
    eventsFrom = newest;
  } catch (error: any) {
    log.warn(`Could not read Stripe's events: ${error?.message || "unknown error"}`);
  } finally {
    reading = false;
  }
}
