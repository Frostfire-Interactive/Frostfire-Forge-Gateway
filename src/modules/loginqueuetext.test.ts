import { expect, test } from "bun:test";

test("the queue line says the realm is starting while its servers come up", async () => {
  const { queueHint } = await import("../webserver/public/js/core/loginqueuetext");
  expect(queueHint(2, 5, null, true)).toBe("The realm is starting up. 2 of 5 in line");
  expect(queueHint(2, 5, 30)).toBe("2 of 5 in line, about 30 s");
});
