import { beforeEach, describe, expect, test } from "bun:test";
import { COVER_SECONDS, MELT_SECONDS, SETTLE_AFTER, SNOW_LOOK, SNOW_LOOK_HEIGHT, SNOW_LOOK_WIDTH, clearSnowCover, getSnowFootstep, groundCover, seedSnowCover, setTileSnow, snowAbout, snowCellAt, snowCoverOn, snowFalling, snowCells, snowBareShares, snowBareSides, SNOW_SIDE_BITS, SNOW_SIDES_ALL, SNOW_MOSTLY_SHIFT, SNOW_CELL_CORNER, SNOW_STOP_SHIFT, SNOW_STOP_WHOLE, SNOW_STOP_FIRST, SNOW_STOP_SECOND, snowCellBit, snowCellData, SNOW_CELL_ART, SNOW_CELL_BARE_SIDE, SNOW_CELL_SELF, SNOW_CELL_SNOW, snowGids, snowGroundColors, SNOW_GROUND_COLORS, snowLookKey, snowLookTable, snowNoiseField, snowShowsAt, stepSnowCover } from "../webserver/public/js/core/snowcover.ts";
import { SNOW_GLSL } from "../webserver/public/js/core/glmap/shaders.ts";
import { useSnow } from "../webserver/public/js/core/glmap/snowmask.ts";

const square = (x: number, y: number, size: number) => ({
  name: "peak", bbox: { x, y, w: size, h: size }, outline: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size]]],
});

describe("settled snow", () => {
  beforeEach(() => clearSnowCover());

  test("snow falls in snowy weather, and rain below freezing falls as snow", () => {
    expect(snowFalling("snowy", { precipitation: 80 })).toBe(0.8);
    expect(snowFalling("rainy", { precipitation: 50, temperature: 20 })).toBe(0.5);
    expect(snowFalling("rainy", { precipitation: 50, temperature: 50 })).toBe(0);
    expect(snowFalling("clear", { precipitation: 0, temperature: 10 })).toBe(0);
    expect(snowFalling("snowy", { precipitation: 0 })).toBe(0);
  });

  test("builds while it snows, faster the harder it snows, until the ground is covered", () => {
    expect(stepSnowCover(0, 1, 20, COVER_SECONDS / 2)).toBeCloseTo(0.5);
    expect(stepSnowCover(0, 0.5, 20, COVER_SECONDS / 2)).toBeCloseTo(0.25);
    expect(stepSnowCover(0.9, 1, 20, COVER_SECONDS)).toBe(1);
  });

  test("stays while it is freezing, and melts once it is not", () => {
    expect(stepSnowCover(0.8, 0, 20, 600)).toBe(0.8);
    expect(stepSnowCover(0.8, 0, 50, MELT_SECONDS / 2)).toBeCloseTo(0.3);
    expect(stepSnowCover(0.8, 0, 50, MELT_SECONDS * 2)).toBe(0);
    // (no weather at all: nothing keeps it)
    expect(stepSnowCover(0.5, 0, undefined, MELT_SECONDS)).toBe(0);
  });

  test("starts from the snow the server sent with the weather, so a reload keeps it, and builds on from there", () => {
    const snowing = { precipitation: 100, temperature: 20 };
    seedSnowCover(0.6, 1000);
    expect(snowCoverOn("snowy", snowing, 1000)).toBeCloseTo(0.6);
    expect(snowCoverOn("snowy", snowing, 61_000)).toBeCloseTo(0.6 + 60 / COVER_SECONDS);
    // a packet without it changes nothing
    seedSnowCover(undefined, 61_000);
    expect(snowCoverOn("snowy", snowing, 61_000)).toBeCloseTo(0.6 + 60 / COVER_SECONDS);
    // nothing sent yet: none
    clearSnowCover();
    expect(snowCoverOn(null, null, 0)).toBe(0);
  });

  test("lies only on the tiles the Snow tab marks, on every map that uses their tileset", () => {
    const tilesets = [{ firstgid: 1, key: "grass" }, { firstgid: 101, key: "town" }, { firstgid: 201, key: "water" }];
    const gids = snowGids(tilesets, { grass: [0, 3], town: [10] }, (ts) => ts.key);
    expect([...gids].sort((a, b) => a - b)).toEqual([1, 4, 111]);
    expect(snowGids(tilesets, {}, (ts) => ts.key).size).toBe(0);
  });

  test("starts to lie only once some snow has fallen, then covers as much of the ground as has settled", () => {
    expect(groundCover(0)).toBe(0);
    expect(groundCover(SETTLE_AFTER)).toBe(0);
    expect(groundCover(1)).toBe(1);
    expect(groundCover(0.54)).toBeCloseTo(0.5);
  });

  test("its patches are cut from noise that repeats seamlessly and covers the ground evenly as the snow builds", () => {
    const size = 64, field = snowNoiseField(size);
    // evenly spread: about as many values in each quarter
    const quarters = [0, 0, 0, 0];
    for (const v of field) quarters[v >> 6]++;
    for (const n of quarters) expect(Math.abs(n - field.length / 4)).toBeLessThan(field.length * 0.01);
    // smooth, across the seam as well as inside
    const at = (x: number, y: number) => field[((y + size) % size) * size + ((x + size) % size)];
    let inside = 0, seam = 0;
    for (let y = 0; y < size; y++) {
      inside += Math.abs(at(31, y) - at(32, y));
      seam += Math.abs(at(size - 1, y) - at(0, y));
    }
    expect(seam / size).toBeLessThan(Math.max(12, (inside / size) * 3));
  });

  test("may lie on a cell where a marked tile shows (under the characters, or sorted with them), out of snow zones", () => {
    const cuts = [{ key: 1, player: true }];
    // 4 x 2: grass (5) is marked; an unmarked flower (9) lies over the grass at (1, 0); on the layer sorted with the
    // characters, a marked tile over the unmarked ground at (2, 0)
    const chunk = { width: 4, height: 2, layers: [
      { name: "ground", zIndex: 0, data: [5, 5, 7, 5, 5, 5, 5, 7] },
      { name: "deco", zIndex: 1, data: [0, 9, 0, 0, 0, 0, 0, 0] },
      { name: "trees", zIndex: 1.5, data: [0, 0, 5, 0, 0, 0, 0, 0] },
    ] };
    expect([...snowCells(chunk, 0, 0, new Set([5]), cuts, null)]).toEqual([255, 255, 255, 255, 255, 255, 255, 0]);
    // never in a snow zone, which is drawn snowy already: here the chunk's cells from x 2 at its origin (10, 20)
    expect([...snowCells(chunk, 10, 20, new Set([5]), cuts, [square(12, 20, 2)])]).toEqual([255, 255, 0, 0, 255, 255, 0, 0]);
    expect([...snowCells(chunk, 0, 0, new Set(), cuts, null)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test("a tile not marked laid over marked ground keeps the snow in the cell, to be cleared only under its art", () => {
    const cuts = [{ key: 1, player: true }];
    // a flower (9) and a path (8) over the grass; a flower over unmarked ground (7); the flower and the grass under it
    // flipped (their flips kept)
    const chunk = { width: 5, height: 1, layers: [
      { name: "ground", zIndex: 0, data: [5, 5, 5, 7, 0x40000005] },
      { name: "deco", zIndex: 1, data: [9, 8, 0, 9, 0x80000009] },
    ] };
    const tops = new Uint32Array(5), covers = new Uint32Array(5);
    expect([...snowCells(chunk, 0, 0, new Set([5]), cuts, null, tops, covers)]).toEqual([255, 255, 255, 0, 255]);
    expect([...tops]).toEqual([5, 5, 5, 0, 0x40000005]);
    expect([...covers]).toEqual([9, 8, 0, 0, 0x80000009]);
  });

  test("snow lies on the topmost marked tile; the topmost tile not marked over it is the one that clears it", () => {
    const cuts = [{ key: 1, player: true }];
    // a marked floor (6) over the grass; a flower (9) over a tuft (8) over the grass
    const chunk = { width: 2, height: 1, layers: [
      { name: "ground", zIndex: 0, data: [5, 5] },
      { name: "deco", zIndex: 1, data: [6, 8] },
      { name: "deco2", zIndex: 1.5, data: [0, 9] },
    ] };
    const tops = new Uint32Array(2), covers = new Uint32Array(2);
    expect([...snowCells(chunk, 0, 0, new Set([5, 6]), cuts, null, tops, covers)]).toEqual([255, 255]);
    expect([...tops]).toEqual([6, 5]);
    expect([...covers]).toEqual([0, 9]);
  });

  test("a tile on a layer over the characters never has snow, marked or not, but the ground under it keeps its own", () => {
    // the layer sorted with the characters at z 4.5 (cut 4); z 5 and 6 are drawn over them
    const cuts = [{ key: 4, player: true }];
    const chunk = { width: 3, height: 1, layers: [
      { name: "Ground", zIndex: 0, data: [5, 5, 5] },
      { name: "Details (Above Player 2)", zIndex: 6, data: [8, 5, 0] },
    ] };
    const tops = new Uint32Array(3), covers = new Uint32Array(3);
    expect([...snowCells(chunk, 0, 0, new Set([5]), cuts, null, tops, covers)]).toEqual([255, 255, 255]);
    expect([...tops]).toEqual([5, 5, 5]);
    expect([...covers]).toEqual([8, 5, 0]);
  });
  test("the cells with no snow give their bare ground: the topmost tile on a layer snow may lie on", () => {
    const cuts = [{ key: 1, player: true }];
    // a path (8) on the ground; a stone (9) over the path; a marked tile over the characters' layer (no snow there,
    // but the ground under it is bare); nothing at all; a cell in a snow zone
    const chunk = { width: 5, height: 1, layers: [
      { name: "ground", zIndex: 0, data: [8, 8, 7, 0, 8] },
      { name: "deco", zIndex: 1, data: [0, 9, 0, 0, 0] },
      { name: "Details (Above Player 1)", zIndex: 4, data: [0, 0, 5, 0, 0] },
    ] };
    const bares = new Uint32Array(5);
    expect([...snowCells(chunk, 0, 0, new Set([5]), cuts, [square(4, 0, 1)], undefined, undefined, bares)]).toEqual([0, 0, 0, 0, 0]);
    expect([...bares]).toEqual([8, 9, 7, 0, 0]);
    // a cell with snow has no bare ground
    const snowy = { width: 2, height: 1, layers: [{ name: "ground", zIndex: 0, data: [5, 8] }] };
    const some = new Uint32Array(2);
    snowCells(snowy, 0, 0, new Set([5]), cuts, null, undefined, undefined, some);
    expect([...some]).toEqual([0, 8]);
  });

  test("the look table has each colour as snowy ground or bare ground by where the map shows it", () => {
    const green = 0x4c8a30, brown = 0x5a4030, edge = 0x7a9a40, unseen = 0x123456;
    // grass (5) all green; a path (8) all brown; the path's edge (6, marked) half green, half brown, with a colour of
    // its own on both sides of the line
    const colors: Record<number, number[]> = { 5: [green, green, green, green], 8: [brown, brown, brown, edge], 6: [green, edge, edge, brown] };
    const { table, complete } = snowLookTable(new Map([[5, 10], [6, 2]]), new Map([[8, 10]]), (gid) => Uint32Array.from(colors[gid]));
    expect(complete).toBe(true);
    expect(table.length).toBe(SNOW_LOOK_WIDTH * SNOW_LOOK_HEIGHT);
    const at = (rgb: number) => table[snowLookKey(rgb)];
    expect(at(green)).toBe(255);
    expect(at(brown)).toBeLessThan(40);
    expect(at(edge)).toBeGreaterThan(40);
    expect(at(edge)).toBeLessThan(215);
    // a colour seen nowhere is snowy ground, as before
    expect(at(unseen)).toBe(255);
    // no bare ground at all: every colour is snowy ground
    expect(snowLookTable(new Map([[8, 1]]), new Map(), (gid) => Uint32Array.from(colors[gid])).table.every((v) => v === 255)).toBe(true);
  });

  test("each marked tile gives how much of it is bare ground, so the colours decide only in a tile partly bare", () => {
    const green = 0x4c8a30, brown = 0x5a4030;
    const colors: Record<number, number[]> = { 5: [green, green, green, green], 8: [brown, brown, brown, brown], 6: [green, green, brown, brown] };
    const of = (gid: number) => (colors[gid] ? Uint32Array.from(colors[gid]) : null);
    const { table } = snowLookTable(new Map([[5, 10], [6, 2]]), new Map([[8, 10]]), of);
    // plain grass (5) is all snowy ground; the path's edge (6) half bare; a gid in a later row (4096 a row)
    const shares = snowBareShares(table, [5, 6, 4100], (gid) => of(gid === 4100 ? 6 : gid));
    expect(shares.length).toBe(2 * SNOW_LOOK_WIDTH);
    expect(shares[5]).toBe(0);
    expect(shares[6]).toBe(128);
    expect(shares[4100]).toBe(128);
    // a tile whose picture cannot be read yet, and none at all
    expect(snowBareShares(table, [7], () => null)[7]).toBe(0);
    expect(snowBareShares(table, [], of).length).toBe(0);
    // the shader reads them from each cell's data (snowCellData), the look table its 64 rows of colours alone
    expect(SNOW_LOOK_HEIGHT).toBe(64);
    expect(SNOW_GLSL).toContain("float(snowCellData(cell, size).b) / 255.0");
  });

  test("each marked tile gives which of its sides are bare ground, so the snow thins out toward stones marked with the grass", () => {
    const green = 0x4c8a30, brown = 0x5a4030;
    const of = (gid: number) => (gid === 5 ? Uint32Array.from([green, green]) : Uint32Array.from([brown, brown]));
    const { table } = snowLookTable(new Map([[5, 10]]), new Map([[8, 10]]), of);
    // 8 x 8 tiles, row by row
    const grid = (pick: (x: number, y: number) => number) => {
      const px = new Int32Array(64);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[y * 8 + x] = pick(x, y);
      return { w: 8, h: 8, px };
    };
    const tiles: Record<number, ReturnType<typeof grid>> = {
      5: grid(() => green), // grass
      6: grid(() => brown), // the path's stones, marked with the grass
      7: grid((x) => (x < 4 ? green : brown)), // the path's edge: grass on the left, stones on the right
      9: grid((x, y) => (x === 3 && y > 2 ? brown : -1)), // a sprout, mostly see-through
      10: grid((x, y) => (y < 6 ? brown : (x + y) % 5 ? brown : green)), // stones with a few blades of grass along the bottom
    };
    // a corner of a sand edge: grass down the left and along the bottom's left half, sand elsewhere
    tiles[12] = grid((x, y) => (x < 2 || (y > 4 && x < 4) ? green : brown));
    const B = SNOW_SIDE_BITS;
    // stones along the right side's top half with a few blades of grass: not bare (where the snow thins out), but mostly
    // bare (for stones meeting stones)
    tiles[13] = grid((x, y) => (x >= 4 && y < 4 ? ((x === 6 && y === 1) || (x === 7 && y === 2) ? green : brown) : green));
    const all = snowBareSides(table, [5, 6, 7, 9, 10, 12, 13, 4100], (gid) => tiles[gid === 4100 ? 7 : gid] ?? null);
    expect(all.length).toBe(2 * SNOW_LOOK_WIDTH);
    const sides = Uint32Array.from(all, (v) => v & SNOW_SIDES_ALL);
    const mostly = (gid: number) => (all[gid] >>> SNOW_MOSTLY_SHIFT) & 255;
    // (a side bare is mostly bare too)
    for (const gid of [5, 6, 7, 9, 10, 12]) expect(mostly(gid) & ~(sides[gid] & 255)).toBe(0);
    expect(sides[13] & B.E1).toBe(0);
    expect(mostly(13) & B.E1).toBe(B.E1);
    expect(sides[5]).toBe(0);
    expect(sides[6]).toBe(SNOW_SIDES_ALL);
    // (the path's edge: its right side, and the stones' halves of its top and bottom, so grass above or below the stones
    // thins out toward them instead of lying whole up to their straight edge)
    const edge = B.E1 | B.E2 | B.N2 | B.S2 | B.NE | B.SE;
    expect(sides[7]).toBe(edge);
    expect(sides[9]).toBe(0);
    expect(sides[10]).toBe(SNOW_SIDES_ALL);
    expect(sides[4100]).toBe(edge);
    // bare only where it is: the top, the right, and the bottom's right half, not the bottom's left half (grass); a
    // corner only where both halves at it are
    expect(sides[12]).toBe(B.N2 | B.E1 | B.E2 | B.S2 | B.NE | B.SE);
    // a tile whose picture cannot be read yet, and none at all
    expect(snowBareSides(table, [11], () => null)[11]).toBe(0);
    expect(snowBareSides(table, [], () => null).length).toBe(0);
  });

  test("each cell's data says which cells round it stop the snow and which have art over it, worked out once for the shader", () => {
    const B = SNOW_SIDE_BITS, C = SNOW_CELL_CORNER, S = SNOW_STOP_SHIFT;
    const E = B.E1 | B.E2;
    const H = 0x80000000;
    // 4 x 3 cells, row by row: grass (5), the path's edge (7, bare along its right side), stones marked with the grass
    // (6, bare all round), and a cell with no snow (0)
    const w = 4, h = 3;
    const layout = [5, 5, 5, 0, 5, 7, 5, 5, 6, 5, 5, 5];
    const sides = new Uint32Array(16), shares = new Uint8Array(16);
    sides[6] = SNOW_SIDES_ALL; sides[7] = E; shares[7] = 128; shares[6] = 255;
    const covers = new Uint8Array(w * h);
    covers[1] = 1; // a flower over the grass at (1, 0)
    const data = (tops: Uint32Array, x0 = 0, y0 = 0, x1 = w, y1 = h) => {
      const cells = Uint8Array.from(tops, (t) => (t ? 255 : 0));
      const out = new Uint8Array((x1 - x0) * (y1 - y0) * 4);
      snowCellData(out, w, h, cells, tops, covers, sides, shares, x0, y0, x1, y1);
      return (x: number, y: number) => { const o = ((y - y0) * (x1 - x0) + x - x0) * 4; return { stops: out[o], flags: out[o + 1], share: out[o + 2], art: out[o + 3] }; };
    };
    const bit = snowCellBit;
    const at = data(Uint32Array.from(layout));
    const whole = (side: keyof typeof S) => SNOW_STOP_WHOLE << S[side];
    // the grass right of the path's edge thins out toward its bare side, and toward the cell with no snow (a corner)
    expect(at(2, 1).stops).toBe(whole("W"));
    expect(at(2, 1).flags & C.NE).toBe(C.NE);
    // left of it the edge's grass faces it: only the stones below stop it
    expect(at(0, 1).stops).toBe(whole("S"));
    expect(at(1, 1)).toEqual({ stops: 0, flags: C.SW | SNOW_CELL_BARE_SIDE | SNOW_CELL_SNOW, share: 128, art: bit(0, -1) });
    // the stones stop it in their own cell; the cell with no snow too, and none lies in it
    expect(at(0, 2).flags).toBe(SNOW_CELL_SELF | SNOW_CELL_BARE_SIDE | SNOW_CELL_SNOW);
    expect(at(3, 0).flags).toBe(SNOW_CELL_SELF);
    // past the edge of the cells nothing stops it
    expect(at(0, 0).stops).toBe(0);
    expect(at(3, 2).stops).toBe(0);
    expect(at(3, 2).flags & 0xf0).toBe(0);
    // the flower's own cell, and the cells round it, know of its art; the cells further off do not
    expect(at(1, 0).flags & SNOW_CELL_ART).toBe(SNOW_CELL_ART);
    expect(at(0, 0).art).toBe(bit(1, 0));
    expect(at(2, 1).art).toBe(bit(-1, -1));
    expect(at(3, 2).art).toBe(0);
    expect(at(0, 0).flags & SNOW_CELL_ART).toBe(0);
    // the path's edge drawn flipped across: its bare side faces left, so the grass there thins out toward it instead
    const flipped = data(Uint32Array.from(layout, (g, i) => (i === 5 ? (g | H) >>> 0 : g)));
    expect(flipped(0, 1).stops).toBe(whole("S") | whole("E"));
    expect(flipped(2, 1).stops).toBe(0);
    expect(flipped(2, 1).flags & C.NE).toBe(C.NE);
    // stones meeting stones: a bare side facing one bare there too does not stop it (right of the path's edge, another
    // drawn flipped, its bare side to the left)
    const meeting = data(Uint32Array.from(layout, (g, i) => (i === 6 ? (7 | H) >>> 0 : g)));
    expect(meeting(2, 1).stops & (3 << S.W)).toBe(0);
    expect(meeting(1, 1).stops & (3 << S.E)).toBe(0);
    // a side bare along one half only stops the snow along that half: the corner of a sand edge above grass, its
    // bottom's right half bare, its left half grass running on into the grass below
    sides[8] = B.N1 | B.N2 | B.E1 | B.E2 | B.S2 | B.NE | B.SE;
    const corner = data(Uint32Array.from(layout, (g, i) => (i === 2 ? 8 : g)));
    expect(corner(2, 1).stops).toBe(whole("W") | (SNOW_STOP_SECOND << S.N));
    // drawn flipped across, the bare half is the left one
    const cornerFlipped = data(Uint32Array.from(layout, (g, i) => (i === 2 ? (8 | H) >>> 0 : g)));
    expect(cornerFlipped(2, 1).stops).toBe(whole("W") | (SNOW_STOP_FIRST << S.N));
    // and the grass beside the one below does not stop at the corner, where the grass runs on
    expect(corner(1, 1).flags & C.NE).toBe(0);
    // sand meeting sand where one side's half is only mostly bare (a few blades of grass): it does not stop the snow, and
    // the colours decide in that cell
    sides[9] = (B.E1 | B.E2) << SNOW_MOSTLY_SHIFT;
    const nearly = data(Uint32Array.from(layout, (g, i) => (i === 5 ? 9 : i === 6 ? (7 | H) >>> 0 : g)));
    expect(nearly(1, 1).stops & (3 << S.E)).toBe(0);
    expect(nearly(1, 1).flags & SNOW_CELL_BARE_SIDE).toBe(SNOW_CELL_BARE_SIDE);
    // where it has none of it, it does
    sides[9] = 0;
    const not = data(Uint32Array.from(layout, (g, i) => (i === 5 ? 9 : i === 6 ? (7 | H) >>> 0 : g)));
    expect(not(1, 1).stops & (3 << S.E)).toBe(SNOW_STOP_WHOLE << S.E);
    // only the cells asked for are written, as the whole would have them
    const part = data(Uint32Array.from(layout), 1, 1, 3, 2);
    expect(part(1, 1)).toEqual(at(1, 1));
    expect(part(2, 1)).toEqual(at(2, 1));
    // and the shader reads them as written here
    expect(SNOW_GLSL).toContain("return 1u << uint(k < 4 ? k : k - 1);");
    expect(SNOW_GLSL).toContain("uint how = (here.r >> uint(dx < 0 ? 0 : dx > 0 ? 2 : dy < 0 ? 4 : 6)) & 3u;");
    expect(SNOW_GLSL).toContain("if ((here.g & (16u << uint((dy > 0 ? 2 : 0) + (dx > 0 ? 1 : 0)))) == 0u) continue;");
    expect(SNOW_GLSL).toContain("if (dx != 0) { if (how == 2u) hi.y -= 0.5; else lo.y += 0.5; }");
    expect([S.W, S.E, S.N, S.S]).toEqual([0, 2, 4, 6]);
    expect([C.NW, C.NE, C.SW, C.SE]).toEqual([16, 32, 64, 128]);
    expect([SNOW_STOP_WHOLE, SNOW_STOP_FIRST, SNOW_STOP_SECOND]).toEqual([1, 2, 3]);
    expect(SNOW_GLSL).toContain("const uint SNOW_CELL_SELF = 1u, SNOW_CELL_BARE_SIDE = 2u, SNOW_CELL_SNOW = 4u, SNOW_CELL_ART = 8u;");
    expect([SNOW_CELL_SELF, SNOW_CELL_BARE_SIDE, SNOW_CELL_SNOW, SNOW_CELL_ART]).toEqual([1, 2, 4, 8]);
  });

  test("where the colours decide, the snow never lies whole on the edge of a cell it may not lie on", () => {
    // SNOW_GLSL snowOver, as written there: room is the fade toward the cells it may not lie on, look the colour's look
    const line = "room = mix(room, mix(room, 1.0, abs(2.0 * look - 1.0) * room) * smoothstep(0.35, 0.65, look), decide);";
    expect(SNOW_GLSL).toContain(line);
    const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const decided = (room: number, look: number) => mix(room, 1, Math.abs(2 * look - 1) * room) * smooth(0.35, 0.65, look);
    for (const look of [0, 0.3, 0.5, 0.8, 1]) expect(decided(0, look)).toBe(0);
    // grass carries it on further than the fade, bare ground has none, and it grows as the fade does
    expect(decided(0.5, 1)).toBeGreaterThan(0.5);
    expect(decided(0.5, 1)).toBeLessThan(1);
    expect(decided(0.5, 0.1)).toBe(0);
    expect(decided(0.2, 1)).toBeLessThan(decided(0.4, 1));
    expect(decided(1, 1)).toBe(1);
  });

  test("the look table is made again once a tile's picture can be read", () => {
    const { table, complete } = snowLookTable(new Map([[5, 1]]), new Map([[8, 1]]), (gid) => (gid === 8 ? null : Uint32Array.from([0x00ff00])));
    expect(complete).toBe(false);
    expect(table[snowLookKey(0x00ff00)]).toBe(255);
  });

  test("the look table is keyed as SNOW_GLSL reads it: 6 bits a channel, 4096 across", () => {
    expect(snowLookKey(0xffffff)).toBe(SNOW_LOOK_WIDTH * SNOW_LOOK_HEIGHT - 1);
    expect(snowLookKey(0x040000)).toBe(1 << 12);
    expect(snowLookKey(0x000400)).toBe(1 << 6);
    expect(snowLookKey(0x000007)).toBe(1);
    expect(snowLookKey(0x000003)).toBe(0);
    expect(SNOW_GLSL).toContain("ivec3(clamp(c, 0.0, 1.0) * 255.0 + 0.5) >> 2");
    expect(SNOW_GLSL).toContain("(q.r << 12) | (q.g << 6) | q.b");
    expect(SNOW_GLSL).toContain(`ivec2(k % ${SNOW_LOOK_WIDTH}, k / ${SNOW_LOOK_WIDTH})`);
  });

  test("each marked tile gives the few colours its ground is drawn in, never the bare ground's", () => {
    const grass = 0x2a6a20, grassDark = 0x245c1c, fleck = 0x80c040, stone = 0x808080;
    // (gid 5: plain grass, two colours and a fleck; gid 6: half grass, half stones; gid 7: a picture not there yet)
    const tiles: Record<number, Uint32Array> = {
      5: Uint32Array.from([...Array(10).fill(grass), ...Array(5).fill(grassDark), fleck]),
      6: Uint32Array.from([...Array(8).fill(grass), ...Array(8).fill(stone)]),
    };
    const colorsOf = (gid: number) => tiles[gid] ?? null;
    const table = new Uint8Array(SNOW_LOOK_WIDTH * SNOW_LOOK_HEIGHT).fill(255);
    table[snowLookKey(stone)] = 0;
    const out = snowGroundColors(table, [5, 6, 7], colorsOf);
    const of = (gid: number) => [...out.subarray(gid * SNOW_GROUND_COLORS, (gid + 1) * SNOW_GROUND_COLORS)];
    expect(out.length).toBe(SNOW_LOOK_WIDTH * SNOW_GROUND_COLORS);
    // (most used first, each as its key + 1; the fleck is under an eighth of the tile)
    expect(of(5)).toEqual([snowLookKey(grass) + 1, snowLookKey(grassDark) + 1, 0, 0]);
    // (the stones are the bare ground's colour: never a ground colour, though half the tile)
    expect(of(6)).toEqual([snowLookKey(grass) + 1, 0, 0, 0]);
    expect(of(7)).toEqual([0, 0, 0, 0]);
    expect(snowGroundColors(table, [], colorsOf).length).toBe(0);
  });

  test("a tile not marked over snowy ground has snow on the px drawn in the colours of the marked tile under it", () => {
    // (keyed as snowLookKey and snowGroundColors keep them: the key + 1, four to a gid, 4096 gids across)
    expect(SNOW_GLSL).toContain("ivec2 at = ivec2(gid % 4096, gid / 4096);");
    expect(SNOW_GLSL).toContain("uint key = uint((q.r << 12) | (q.g << 6) | q.b) + 1u;");
    expect(SNOW_GLSL).toContain("return any(equal(ground, uvec4(key)));");
    expect(SNOW_GLSL).toContain("return texelFetch(uSnowGround, at, 0);");
    // (only in a cell with snow, and that art is not cleared from under itself)
    expect(SNOW_GLSL).toContain("if (uSnowLooks == 0 || (snowCellData(cell, size).g & SNOW_CELL_SNOW) == 0u) return uvec4(0u);");
    expect(SNOW_GLSL).toContain("vec2 art = uSnowMasked == 1 && !onArt ? snowUnderArt(px, cell, here) : vec2(0.0);");
    // (art drawn in the ground's colours casts no shadow on the snow round it: no grey line along the tile's edges)
    expect(SNOW_GLSL).toContain("return o == k2 && raw != 0u && !snowGroundColour(t.rgb, ground) ? t.a : 0.0;");
    // (the colours of the ground in the art's own cell, not the cell shaded: that may have a marked overlay on its ground)
    expect(SNOW_GLSL).toContain("uvec4 ground = snowGroundOf(n, size);");
    expect(SNOW_GLSL).toContain("uvec4 ground = k == 0 ? g0 : k == 1 ? g1 : k == 2 ? g2 : g3;");
    expect(SNOW_GROUND_COLORS).toBe(4);
  });

  test("after a teleport the snow mask covers the chunks round the camera, not the ones left behind too", async () => {
    const src = await Bun.file(new URL("../webserver/public/js/core/glmap/snowmask.ts", import.meta.url)).text();
    expect(src).toContain("Math.abs(cx - cam[0]) <= NEAR_CHUNKS && Math.abs(cy - cam[1]) <= NEAR_CHUNKS");
    // (made again once the chunks change when it was too large to make, so the snow comes back)
    expect(src).toContain("const retry = !!m && m.tooBig && boxKey(box) !== m.span;");
    // (a chunk carried into a moved mask only when filled in whole and lying whole in it)
    expect(src).toContain("if (x < 0 || y < 0 || x + rec.w > to.width || y + rec.h > to.height) continue;");
  });

  test("one cell read alone is as snowCells has it", () => {
    const cuts = [{ key: 1, player: true }];
    const chunk = { width: 3, height: 1, layers: [
      { name: "ground", zIndex: 0, data: [5, 5, 7] },
      { name: "deco", zIndex: 1, data: [0, 9, 0] },
    ] };
    const gids = new Set([5]);
    expect(snowCellAt(chunk, 0, 0, 0, 0, gids, cuts, null)).toEqual({ top: 5, cover: 0 });
    expect(snowCellAt(chunk, 0, 0, 1, 0, gids, cuts, null)).toEqual({ top: 5, cover: 9 });
    expect(snowCellAt(chunk, 0, 0, 2, 0, gids, cuts, null)).toBeNull();
    expect(snowCellAt(chunk, 0, 0, 3, 0, gids, cuts, null)).toBeNull();
  });
});

describe("no snow", () => {
  beforeEach(() => clearSnowCover());

  test("there is snow to work out while it falls and while it still shows, and none otherwise", () => {
    expect(snowAbout()).toBe(false);
    snowCoverOn("rainy", { precipitation: 100, temperature: 60 }, 0);
    expect(snowAbout()).toBe(false);
    // it starts to snow: nothing lies yet
    snowCoverOn("snowy", { precipitation: 100, temperature: 20 }, 1000);
    expect(snowAbout()).toBe(true);
    // it has stopped, with snow on the ground: until that has melted
    seedSnowCover(0.5, 2000);
    snowCoverOn("clear", { temperature: 50 }, 2000);
    expect(snowAbout()).toBe(true);
    snowCoverOn("clear", { temperature: 50 }, 2000 + MELT_SECONDS * 1000);
    expect(snowAbout()).toBe(false);
    // too little fell to show, and it is too cold for it to melt
    seedSnowCover(SETTLE_AFTER / 2, 0);
    snowCoverOn("clear", { temperature: 10 }, 60_000);
    expect(snowAbout()).toBe(false);
  });

  test("without snow the map renderer reads no chunk and makes no texture", () => {
    const w = globalThis as any, had = w.window;
    const calls: string[] = [], set: Record<string, unknown> = {};
    const gl: any = new Proxy({}, { get: (_t, name: string) => (...args: unknown[]) => {
      calls.push(name);
      if (name.startsWith("uniform")) set[String(args[0])] = args[1];
    } });
    w.window = { get mapData() { throw new Error("the map was read"); } };
    try {
      useSnow(gl, (name) => name as any);
    } finally {
      w.window = had;
    }
    expect(calls.filter((c) => !c.startsWith("uniform"))).toEqual([]);
    expect(set.uSnow).toBe(0);
    expect(set.uSnowMasked).toBe(0);
    // (a sampler of each kind needs its own unit, or nothing at all is drawn)
    const units = ["uSnowMask", "uSnowNoise", "uSnowTop", "uSnowLook", "uSnowCell", "uSnowGround"].map((name) => set[name]);
    expect(new Set(units).size).toBe(6);
    expect(units.every((unit) => Number(unit) > 3)).toBe(true);
  });
});

describe("snow under the feet", () => {
  test("its patches are read with the numbers the shader draws them with", () => {
    const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
    for (const line of [
      `const float SNOW_DRIFT_PX = ${f(SNOW_LOOK.driftPx)};`,
      `const float SNOW_CLUMP_PX = ${f(SNOW_LOOK.clumpPx)};`,
      `const float SNOW_GRAIN_PX = ${f(SNOW_LOOK.grainPx)};`,
      `const float SNOW_FLECKS = ${f(SNOW_LOOK.flecks)};`,
      `const float SNOW_SOFT = ${f(SNOW_LOOK.soft)};`,
      `const float SNOW_DETAIL = ${f(SNOW_LOOK.detail)};`,
      `const float SNOW_A = ${f(SNOW_LOOK.a)}, SNOW_B = ${f(SNOW_LOOK.b)};`,
      `px / SNOW_CLUMP_PX + ${SNOW_LOOK.clumpShift}`,
      `px / SNOW_GRAIN_PX + ${SNOW_LOOK.grainShift}`,
    ]) expect(SNOW_GLSL).toContain(line);
  });

  test("none shows before it settles, it all does once fully settled, and more of the ground as it builds", () => {
    const field = snowNoiseField(64);
    const share = (cover: number) => {
      let n = 0;
      for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (snowShowsAt(x * 37, y * 41, cover, field, 64)) n++;
      return n / 1600;
    };
    expect(share(0)).toBe(0);
    expect(share(1)).toBe(1);
    const half = share(0.5);
    expect(half).toBeGreaterThan(0.25);
    expect(half).toBeLessThan(0.75);
    expect(share(0.3)).toBeLessThan(half);
  });

  test("the footstep sound on snow comes with the snow tiles, none when the server names none", () => {
    setTileSnow({ grass: [1] }, "snow_step.mp3");
    expect(getSnowFootstep()).toBe("snow_step.mp3");
    setTileSnow({ grass: [1] });
    expect(getSnowFootstep()).toBe("");
  });
});
