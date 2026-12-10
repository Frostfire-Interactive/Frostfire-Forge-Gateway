import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// (CRLF where git checks it out so, on Windows)
const workflow = readFileSync(join(import.meta.dir, "../../.github/workflows/release.yml"), "utf8").replace(/\r\n/g, "\n");

/** A job's lines, from its key to the next job's. */
function job(name: string): string {
  const at = workflow.indexOf(`\n  ${name}:\n`);
  if (at < 0) return "";
  const next = workflow.slice(at + 1).search(/\n  [a-z][a-z0-9-]*:\n/);
  return next < 0 ? workflow.slice(at) : workflow.slice(at, at + 1 + next);
}

describe("the release workflow's map render job", () => {
  test("runs the map render test on macOS, so it can drive Safari", () => {
    const mapRender = job("map-render");
    expect(mapRender).toContain("runs-on: macos-latest");
    expect(mapRender).toContain("sudo safaridriver --enable");
    expect(mapRender).toContain("run: bun test ./src/modules/maprender.test.ts");
  });

  test("runs it in Safari and Chrome, and fails when either is missing", () => {
    const mapRender = job("map-render");
    expect(mapRender).toContain("MAP_RENDER_BROWSERS: chrome,safari");
    expect(mapRender).toContain('MAP_RENDER_REQUIRED: "1"');
  });

  test("has no condition, so it runs for main and for release tags alike", () => {
    expect(job("map-render")).not.toMatch(/\n    if:/);
  });

  test("comes before anything is published", () => {
    // (every other publishing job needs publish-docker, directly or through publish-production)
    expect(job("publish-docker")).toContain("needs: [map-render]");
    expect(job("publish-production")).toMatch(/needs: \[[^\]]*publish-docker/);
    expect(job("deploy")).toMatch(/needs: \[[^\]]*publish-docker/);
  });
});

describe("the map render page in Safari", () => {
  // Safari failed the setup with only "setup: ": its img.decode() refuses an image made from a data URL that is not
  // on the page, and the DOMException it rejects with has an empty stack, which `??` kept instead of the message.
  const harness = readFileSync(join(import.meta.dir, "maprender/harness.ts"), "utf8").replace(/\r\n/g, "\n");

  test("waits for an image's load event, not img.decode()", () => {
    expect(harness).not.toContain(".decode()");
    expect(harness).toContain("async function loadImage(src: string): Promise<HTMLImageElement>");
  });

  test("says what went wrong when an error has no stack", () => {
    expect(harness).toContain("function describe(error: unknown): string");
    expect(harness).not.toContain("error.stack ?? error.message");
  });
});
