import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(join(import.meta.dir, "../webserver/public", path), "utf8").replace(/\r\n/g, "\n");
const html = read("character.html");
const script = read("js/web/character.ts");
const css = read("css/character.css");

describe("the character page while a subscription is needed to play", () => {
  test("there is no notice box: the characters themselves show it", () => {
    expect(html).not.toContain("subscription-needed");
    expect(html).not.toContain("You can still make and look over your characters.");
    expect(script).not.toContain("subscription-needed");
  });

  test("it asks the gateway whether this account is locked out, before the characters load", () => {
    expect(script).toContain("fetch('/api/subscription', { headers: authHeaders(), cache: 'no-store' })");
    expect(script).toContain("subscriptionNeeded = !!info?.loginLocked;");
    // (a locked guest's page must not go on to the game and be sent back)
    expect(script).toContain("if (characterToken) void checkSubscription().then(load);");
  });

  test("each character's name is red with a lock beside it", () => {
    const rows = script.slice(script.indexOf("function renderCharacters(): void {"), script.indexOf("function renderClasses(): void {"));
    expect(rows).toContain('class="cc-class${subscriptionNeeded ? \' cc-locked\' : \'\'}"');
    expect(rows).toContain("${subscriptionNeeded ? LOCK_ICON : ''}");
    expect(script).toContain('const LOCK_ICON = \'<svg class="cc-lock"');
    expect(css).toMatch(/\.cc-class\.cc-locked \.cc-class-name,\s*\.cc-class\.cc-locked\.selected \.cc-class-name \{[^}]*color: #ff6b5e;/);
    expect(css).toMatch(/\.cc-lock \{/);
  });

  test("hovering a locked character shows a tooltip asking to subscribe", () => {
    expect(html).toContain('<div id="lock-tooltip" class="cc-tooltip" role="tooltip" hidden>Subscribe to play this character.</div>');
    expect(script).toContain("row.addEventListener('mouseenter', () => showLockTooltip(row));");
    expect(script).toContain("row.addEventListener('mouseleave', hideLockTooltip);");
    expect(css).toMatch(/\.cc-tooltip \{[^}]*position: fixed;/);
    expect(css).toMatch(/\.cc-tooltip\[hidden\] \{\s*display: none;/);
  });

  test("Play becomes Subscribe, which opens Manage Profile in a new tab, instead of a greyed-out Play", () => {
    expect(script).toContain("const subscribing = subscriptionNeeded && mode === 'list';");
    expect(script).toContain("play.disabled = busy || (!subscribing && selectedCharacterId === null);");
    expect(script).toContain("play.textContent = subscribing ? 'Subscribe' : busy && mode === 'list' ? 'Entering...' : 'Play';");
    // (a new tab: this page stays, and asks again when the player comes back to it)
    expect(script).toContain("if (subscriptionNeeded) { window.open('/manage-profile', '_blank', 'noopener'); return; }");
    expect(script).not.toContain("window.location.href = '/manage-profile'");
    // A double click on a locked character does not open the subscribe page.
    expect(script).toContain("row.addEventListener('dblclick', () => { if (!subscriptionNeeded) void play(); });");
  });

  test("asked again on coming back to the tab, after subscribing elsewhere, and a lifted lock loads the characters again", () => {
    expect(script).toContain("document.addEventListener('visibilitychange', () => { if (!document.hidden && characterToken) void checkSubscription(); });");
    expect(script).toContain("if (was && !subscriptionNeeded) void load();");
    expect(script).toContain("else if (!was && subscriptionNeeded && mode === 'list') setMode('list');");
  });

  test("a character can still be made while locked, but a guest's class pick (which enters the game) cannot", () => {
    expect(script).toContain("|| (mode === 'pick' && subscriptionNeeded);");
    const create = script.slice(script.indexOf("const create = (): Promise<void> => run(async () => {"), script.indexOf("function openDelete(): void {"));
    expect(create).not.toContain("subscriptionNeeded");
    expect(create).toMatch(/selectedCharacterId = Number\(r\.body\?\.id\) \|\| null;\s*await load\(\);\s*\}\);/);
  });

  test("a locked guest whose character is made stays here, told why, instead of a round trip through the game", () => {
    const pick = script.slice(script.indexOf("async function loadPick(): Promise<void> {"), script.indexOf("function setMode(next: Mode): void {"));
    expect(pick).toContain("byId('class-panel')!.hidden = true;");
    expect(pick).toContain("showError('A subscription is needed to play. Create an account to subscribe.');");
    expect(pick.indexOf("if (subscriptionNeeded)")).toBeLessThan(pick.indexOf("window.location.href = '/game'"));
  });
});

describe("realm selection no longer stops a locked account", () => {
  const realmHtml = read("realm-selection.html");
  const realmScript = read("js/web/realm-selection.ts");
  const realmCss = read("css/realm-selection.css");
  const game = read("js/core/socket.ts");

  test("the realm page has no subscription notice", () => {
    for (const text of ["subscription-needed", "subscribe-button", "A subscription is needed to play."]) {
      expect(realmHtml).not.toContain(text);
      expect(realmScript).not.toContain(text);
    }
    expect(realmCss).not.toContain("#subscription-needed");
    expect(realmScript).not.toContain("showSubscriptionNeeded");
  });

  test("a locked account goes on to the character page, which shows it", () => {
    expect(realmScript).toContain("window.location.href = !account.guest || account.locked || await characterNeeded() ? '/character' : '/game';");
  });

  test("the game sends a locked account to the character page", () => {
    const refusal = game.slice(game.indexOf("subscriptionRequired = true;"), game.indexOf("throw new Error('Failed to obtain connection token from gateway');"));
    expect(refusal).toContain("window.location.href = '/character';");
  });
});
