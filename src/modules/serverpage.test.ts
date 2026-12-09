import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(join(import.meta.dir, "../webserver/public", path), "utf8").replace(/\r\n/g, "\n");
const panel = read("js/core/controlpanelbridge.ts");
const css = read("css/controlpanel.css");
const server = panel.slice(panel.indexOf("  private renderServer("), panel.indexOf("  // ------------------------------------------------------------------- world"));
const stripe = panel.slice(panel.indexOf("  private renderStripe("), panel.indexOf("  private renderServer("));

describe("the control panel's Server page", () => {
  // Paired on the twelve-column grid, a card was stretched to the height of the one beside it: Restart, one row, stood
  // as tall as the Stripe form.
  test("lays its cards in two columns, each card as tall as what it holds", () => {
    expect(server).toContain('const columns = el("div", "cp-columns");');
    expect(server).toContain('const left = columns.appendChild(el("div", "cp-column"));');
    expect(server).toContain('const right = columns.appendChild(el("div", "cp-column"));');
    expect(css).toMatch(/\.cp-columns \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*align-items: start;/);
    expect(css).toMatch(/\.cp-column \{[^}]*flex-direction: column;/);
    expect(server).not.toContain("tl-span-6");
    expect(stripe).not.toContain("tl-span-6");
  });

  test("puts one column under the other on a narrow window", () => {
    expect(css).toMatch(/@media \(max-width: 899px\) \{\n  \.cp-columns \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });

  test("keeps status, creatures and the whitelist on the left, and the rest on the right", () => {
    const order = (title: string) => server.indexOf(`this.card(${title}`);
    expect(order('left, "Status"')).toBeGreaterThan(-1);
    expect(order('left, "Creatures"')).toBeGreaterThan(order('left, "Status"'));
    expect(order('left, "Whitelist"')).toBeGreaterThan(order('left, "Creatures"'));
    expect(order('right, "Restart or shut down"')).toBeGreaterThan(-1);
    expect(order('right, "Subscriptions"')).toBeGreaterThan(order('right, "Restart or shut down"'));
    expect(server).toContain("this.renderStripe(right);");
  });

  test("restart and shut down share one danger card, each with its own error", () => {
    expect(server).toContain('danger.root.classList.add("tl-card-danger");');
    expect(server).toContain("danger.root.appendChild(this.errorSlot(shutdownKey));");
    expect(server).toContain('{ action: "server.restart", kind: "danger", icon: "restart" }');
    expect(server).toContain('{ action: "server.shutdown", kind: "danger", icon: "power" }');
    expect(server).toContain('{ action: "server.restart.cancel" }');
    // (the dialogs still say all of what happens after the server stops)
    expect(server).toContain("under Docker it is started again at once; if it was started by hand it stays down until someone starts it. You can cancel the restart until the countdown ends.");
    expect(server).toContain("Under Docker it is started again at once; if it was started by hand it stays down until someone starts it. This cannot be cancelled.");
  });

  test("shows what Stripe has saved side by side, not one row each", () => {
    expect(stripe).toContain('const saved = el("dl", "tl-facts tl-facts-grid tl-facts-inline");');
    expect(stripe).not.toContain('this.row(status, "Secret key"');
    expect(stripe).not.toContain('this.row(status, "Price"');
    expect(stripe).toContain('const form = el("div", "tl-form cp-stripe-form");');
    expect(css).toMatch(/\.cp-stripe-form \{[^}]*margin-top:/);
  });

  test("the cluster's nodes table stays on top, across the page", () => {
    expect(server.indexOf("this.renderNodes(page)")).toBeGreaterThan(-1);
    expect(server.indexOf("this.renderNodes(page)")).toBeLessThan(server.indexOf("page.appendChild(columns)"));
  });
});
