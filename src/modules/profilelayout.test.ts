import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(join(import.meta.dir, "../webserver/public", path), "utf8").replace(/\r\n/g, "\n");
const html = read("manage-profile.html");
const css = read("css/manage-profile.css");
const script = read("js/web/manageprofile.ts");
const content = html.slice(html.indexOf('<div id="profile-content"'), html.indexOf('<div id="reveal-email-modal"'));

describe("the Manage Profile page's layout", () => {
  // Paired cards each ended at their own height (align-items: start), leaving holes beside the shorter one.
  test("a pair of cards is as tall as its taller card, with the buttons along the bottom", () => {
    expect(css).toMatch(/\.card-grid \{[^}]*align-items: stretch;/);
    expect(css).toMatch(/\.setting-card \{[^}]*display: flex;[^}]*flex-direction: column;/);
    expect(css).toMatch(/\.card-foot \{[^}]*margin-top: auto;/);
    for (const button of ["change-email-btn", "change-password-btn", "totp-enable-btn", "webauthn-add-btn"]) {
      const at = content.indexOf(`id="${button}"`);
      expect(content.lastIndexOf('<div class="card-foot">', at)).toBeGreaterThan(content.lastIndexOf('<div class="setting-card', at));
    }
  });

  test("the cards are grouped under Sign-in and Two-factor authentication", () => {
    const signIn = content.indexOf('<h2 class="section-title">Sign-in</h2>');
    const twoFactor = content.indexOf('<h2 class="section-title">Two-factor authentication</h2>');
    expect(signIn).toBeGreaterThan(-1);
    expect(content.indexOf('id="change-email-btn"')).toBeGreaterThan(signIn);
    expect(content.indexOf('id="change-password-btn"')).toBeLessThan(twoFactor);
    expect(content.indexOf('id="totp-enable-btn"')).toBeGreaterThan(twoFactor);
    expect(content.indexOf('id="webauthn-add-btn"')).toBeGreaterThan(twoFactor);
  });

  test("the warning stays at the top of the page and says what clears it", () => {
    const banner = content.indexOf('id="security-banner"');
    expect(banner).toBeGreaterThan(-1);
    expect(banner).toBeLessThan(content.indexOf('<div class="profile-card">'));
    expect(content).not.toContain("Enable at least one method above");
    expect(content).toContain('Turn on <em>Required at sign-in</em> for at least one method: email, an authenticator app or a security key.');
    // (what clears it is unchanged: any of the three switched on)
    expect(script).toContain("(document.getElementById('require-email') as HTMLInputElement).checked;");
  });

  test("the subscription is one slim bar across the page, with its parts kept", () => {
    const bar = content.slice(content.indexOf('id="subscription-grid"'), content.indexOf("</div>\n\n                </div>", content.indexOf('id="subscription-grid"')));
    expect(bar).toContain('id="subscription-grid" class="subscription-bar setting-card hidden"');
    for (const id of ["subscription-badge", "subscribe-btn", "manage-subscription-btn", "subscription-ends"]) expect(bar).toContain(`id="${id}"`);
    expect(css).toMatch(/\.subscription-bar \{[^}]*flex-direction: row;[^}]*align-items: center;/);
  });

  test("on a phone the cards are one column, and the bar wraps", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 760px)"));
    expect(phone).toMatch(/\.card-grid \{\s*grid-template-columns: minmax\(0, 1fr\);/);
    expect(phone).toMatch(/\.subscription-bar \{[^}]*flex-wrap: wrap;/);
  });
});
