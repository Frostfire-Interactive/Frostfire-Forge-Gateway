import { expect, test } from "bun:test";

// The item picker of the editors: Enter on its search box takes the only match and closes it. The key must stop there,
// or the browser presses the field's button with it once the focus is back on it, and the picker opens again.
test("Enter in the picker's search box takes the only match and goes no further", async () => {
  const source = await Bun.file(new URL("../webserver/public/js/core/toolfields.ts", import.meta.url)).text();
  const handler = /search\.input\.addEventListener\("keydown", \(e\) => \{([\s\S]*?)\n    \}\);/.exec(source)?.[1] ?? "";
  expect(handler).toContain("choose(matches[0])");
  expect(handler).toContain("e.preventDefault()");
});
