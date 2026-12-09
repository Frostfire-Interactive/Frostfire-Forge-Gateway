import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { subscriptionEnds } from "../webserver/public/js/core/subscriptionends";

describe("the end date the control panel gives a subscription", () => {
  const now = new Date(2026, 11, 9, 15, 30).getTime();

  test("the last moment of the day picked, in local time", () => {
    expect(subscriptionEnds("2026-12-31", now)).toBe(new Date(2026, 11, 31, 23, 59, 59, 999).getTime());
    // today still counts: it ends tonight
    expect(subscriptionEnds("2026-12-09", now)).toBe(new Date(2026, 11, 9, 23, 59, 59, 999).getTime());
  });

  test("none for a day already over, one that does not exist, or nothing picked", () => {
    expect(subscriptionEnds("2026-12-08", now)).toBeNull();
    expect(subscriptionEnds("2027-02-31", now)).toBeNull();
    expect(subscriptionEnds("", now)).toBeNull();
    expect(subscriptionEnds("12/31/2026", now)).toBeNull();
  });
});

describe("the control panel's subscription controls", () => {
  const panel = readFileSync(join(import.meta.dir, "../webserver/public/js/core/controlpanelbridge.ts"), "utf8");

  test("a Stripe secret is typed into a password field and never filled in from what is saved", () => {
    const stripe = panel.slice(panel.indexOf("private renderStripe("), panel.indexOf("private renderServer("));
    expect(stripe).toContain('input.type = "password";');
    expect(stripe).toContain('input.autocomplete = "new-password";');
    // the secrets' fields start from what the admin typed, never from the server
    expect(stripe).toContain("secret(this.drafts.stripeKey,");
    expect(stripe).toContain("secret(this.drafts.stripeWebhook,");
  });

  test("a change is read again after it is made", () => {
    expect(panel).toContain('if (action.startsWith("player.subscription.")) this.askSubscription();');
    expect(panel).toContain('if (action.startsWith("server.stripe.")) this.askStripe();');
  });
});
