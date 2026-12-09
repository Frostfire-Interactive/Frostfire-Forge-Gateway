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
