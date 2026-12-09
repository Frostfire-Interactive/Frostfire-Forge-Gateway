import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(import.meta.dir, "../webserver/public/css/tools.css"), "utf8");
const panel = readFileSync(join(import.meta.dir, "../webserver/public/js/core/controlpanelbridge.ts"), "utf8");

describe("a tool table's headings stand over their columns", () => {
  test("a heading over numbers is aligned right, as they are", () => {
    expect(css).toContain(".tl-table th.tl-num { text-align: right; }");
  });

  test("a heading with no sort button gets the cells' padding, on the tables that do not pad headings themselves", () => {
    expect(css).toContain(".tl-table:not(.tl-table-plain) th:not(:has(> .tl-sort)) { padding: 9px var(--s-4); }");
    // the cells' own padding, which the heading has to match
    expect(css).toMatch(/\.tl-table td \{ padding: 9px var\(--s-4\);/);
  });

  test("the Nodes table builds its headings as plain text, the case those rules cover", () => {
    const nodes = panel.slice(panel.indexOf("private renderNodes("), panel.indexOf("private renderServer("));
    expect(nodes).toContain('el("table", "tl-table")');
    expect(nodes).toContain('el("th", className, label)');
    expect(nodes).not.toContain("tl-sort");
  });
});
