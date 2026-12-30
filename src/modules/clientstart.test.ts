import { expect, test } from "bun:test";

/**
 * The client's modules import each other in circles, so the order they run in hangs on every import. One import too many
 * made input.ts run before the chat box it listens to was there, and the game did not start. This reads the order from
 * the bundle, as the browser runs it.
 */
const built = await Bun.build({ entrypoints: [`${import.meta.dir}/../webserver/public/js/web/core.ts`], target: "browser", format: "esm" });
const lines = (await built.outputs[0]!.text()).split("\n");

/** What each module runs first, and which modules the page starts with. */
const needs = new Map<string, string[]>(), first: string[] = [];
let current: string[] | null = null;
for (const line of lines) {
  const name = /^var (init_\w+) = __esm\(/.exec(line)?.[1];
  if (name) needs.set(name, (current = []));
  else if (line.startsWith("});")) current = null;
  else if (current) { const inner = /^ {2}(init_\w+)\(\);$/.exec(line)?.[1]; if (inner) current.push(inner); }
  else { const top = /^(init_\w+)\(\);$/.exec(line)?.[1]; if (top) first.push(top); }
}

/** The modules in the order their own code runs. */
const order: string[] = [], begun = new Set<string>();
function run(name: string): void {
  if (begun.has(name)) return;
  begun.add(name);
  for (const inner of needs.get(name) ?? []) run(inner);
  order.push(name);
}
first.forEach(run);

test("the page's modules are found in the bundle", () => {
  expect(built.success).toBe(true);
  expect(order).toContain("init_input");
  expect(order.length).toBeGreaterThan(50);
});

test("the elements the input listens to are there before it runs", () => {
  for (const before of ["init_chat", "init_ui", "init_friends"]) expect([before, order.indexOf(before) < order.indexOf("init_input")]).toEqual([before, true]);
});
