import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// (CRLF where git checks it out so, on Windows)
const read = (name: string) => readFileSync(join(import.meta.dir, "../../.github/workflows", name), "utf8").replace(/\r\n/g, "\n");

/** A job's lines, from its key to the next job's. */
function jobOf(workflow: string, name: string): string {
  const at = workflow.indexOf(`\n  ${name}:\n`);
  if (at < 0) return "";
  const next = workflow.slice(at + 1).search(/\n  [a-z][a-z0-9-]*:\n/);
  return next < 0 ? workflow.slice(at) : workflow.slice(at, at + 1 + next);
}

describe.each(["development-release.yml", "production-release.yml"])("the map render job of %s", (file) => {
  const workflow = read(file);
  const job = (name: string) => jobOf(workflow, name);

  test("runs the map render test", () => {
    const mapRender = job("map-render");
    expect(mapRender).toContain("run: bun test ./src/modules/maprender.test.ts");
  });

  test("runs it in Chrome only (Safari fails on the runner), and fails when Chrome is missing", () => {
    const mapRender = job("map-render");
    expect(mapRender).toContain("MAP_RENDER_BROWSERS: chrome");
    expect(mapRender).not.toContain("safari");
    expect(mapRender).toContain('MAP_RENDER_REQUIRED: "1"');
  });

  test("has no condition, so it always runs", () => {
    expect(job("map-render")).not.toMatch(/\n    if:/);
  });

});

describe("the map render job comes before anything is published", () => {
  test("in development", () => {
    const workflow = read("development-release.yml");
    expect(jobOf(workflow, "publish-development")).toMatch(/needs: \[[^\]]*map-render/);
    expect(jobOf(workflow, "create-prerelease")).toContain("needs: [publish-development]");
  });

  test("in production", () => {
    const workflow = read("production-release.yml");
    expect(jobOf(workflow, "version")).toMatch(/needs: \[[^\]]*map-render/);
    expect(jobOf(workflow, "publish-production")).toContain("needs: [version]");
    expect(jobOf(workflow, "create-release")).toMatch(/needs: \[[^\]]*publish-production/);
    expect(jobOf(workflow, "deploy")).toMatch(/needs: \[[^\]]*publish-production/);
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
