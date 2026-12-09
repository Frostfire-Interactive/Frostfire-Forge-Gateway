import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const core = join(import.meta.dir, "../webserver/public/js/core");
const mobileIndex = readFileSync(join(core, "glmap-mobile/index.ts"), "utf8");
const mobileResources = readFileSync(join(core, "glmap-mobile/resources.ts"), "utf8");
const snowmask = readFileSync(join(core, "glmap/snowmask.ts"), "utf8");

/** The units the mobile tile program's own samplers read (uniform1i(p.u("uChunk"), 0) and the like). */
function tileProgramUnits(): number[] {
  const at = mobileIndex.indexOf("function useTileProgram(");
  const body = mobileIndex.slice(at, mobileIndex.indexOf("\n}", at));
  return [...body.matchAll(/gl\.uniform1i\(p\.u\("u(?:Chunk|Remap|Atlas|ChunkBelow)"\), (\d+)\)/g)].map((m) => Number(m[1]));
}

describe("the mobile renderer's texture units", () => {
  test("the tile program's samplers are found where this test looks for them", () => {
    expect(tileProgramUnits().sort()).toEqual([0, 1, 2, 3]);
  });

  test("the snow's units are exported, so the units after them are known to be free", () => {
    expect(snowmask).toContain("export const SNOW_TEXTURE_UNITS = [SNOW_UNIT, NOISE_UNIT, TOP_UNIT, LOOK_UNIT, CELL_UNIT, GROUND_UNIT];");
  });

  test("tiles are uploaded on a unit no sampler of the tile program reads", () => {
    // Uploading on unit 4 left the remap (an integer texture) where the snow mask (a float sampler) reads, once the snow
    // came: every tile draw then failed and the mobile map was black, on any map without snow tiles.
    expect(mobileResources).toContain('import { SNOW_TEXTURE_UNITS } from "../glmap/snowmask.js";');
    expect(mobileResources).toContain("const UPLOAD_UNIT = Math.max(LAST_TILE_UNIT, ...SNOW_TEXTURE_UNITS) + 1;");
    const last = Number(mobileResources.match(/const LAST_TILE_UNIT = (\d+);/)?.[1]);
    expect(last).toBe(Math.max(...tileProgramUnits()));
    expect(mobileResources).not.toContain("UPLOAD_UNIT_OFFSET");
  });

  test("that unit is within the 16 every WebGL2 device has for a fragment shader", () => {
    const snow = snowmask.match(/const SNOW_UNIT = (\d+), NOISE_UNIT = (\d+), TOP_UNIT = (\d+), LOOK_UNIT = (\d+), CELL_UNIT = (\d+), GROUND_UNIT = (\d+);/);
    expect(snow).not.toBeNull();
    const upload = Math.max(...tileProgramUnits(), ...snow!.slice(1).map(Number)) + 1;
    expect(upload).toBeLessThan(16);
  });
});
