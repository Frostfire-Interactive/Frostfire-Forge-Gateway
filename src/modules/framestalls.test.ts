import { describe, expect, test } from "bun:test";

// Calls that wait on something outside the frame: on the graphics card, or on a timer a tab out of sight runs only once
// a second or less often. Each was found holding up the game in a profile.
const snowmask = await Bun.file(new URL("../webserver/public/js/core/glmap/snowmask.ts", import.meta.url)).text();
const socket = await Bun.file(new URL("../webserver/public/js/core/socket.ts", import.meta.url)).text();

describe("nothing in a frame or a message waits when it need not", () => {
  test("the snow never asks the graphics card whether its textures are still there (several times a frame, each a wait)", () => {
    expect(snowmask).not.toContain("isTexture(");
    // a lost context is watched for instead, and its textures made again
    expect(snowmask).toContain(`addEventListener("webglcontextlost"`);
  });

  test("a message that waits for the map to load goes on at once when it has loaded", () => {
    const at = socket.indexOf("async function isLoaded()");
    expect(at).toBeGreaterThan(-1);
    const body = socket.slice(at, socket.indexOf("\n}\n", at));
    expect(body.indexOf("if (loaded) return;")).toBeGreaterThan(-1);
    expect(body.indexOf("if (loaded) return;")).toBeLessThan(body.indexOf("setInterval"));
  });
});
