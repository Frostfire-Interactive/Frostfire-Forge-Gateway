import { describe, expect, test } from "bun:test";
import { nameRound, besideMark, clearRock, drawnPart, hasRock, heldAxis, landOf, levelWords, meetings, overlaps, realness, rockShare, rounded, sharedBorders, shoreFades, waterShare, wholeZoom, zoneNameSpot, type Box } from "../webserver/public/js/core/worldmapview.ts";
import { pictureFits } from "../webserver/public/js/core/worldmapdata.ts";

describe("the view of the world map", () => {
  test("the land is what the zones cover together", () => {
    expect(landOf([])).toBeNull();
    expect(landOf([{ bbox: { x: 100, y: 50, w: 200, h: 100 } }, { bbox: { x: 20, y: 120, w: 90, h: 300 } }])).toEqual({ x: 20, y: 50, w: 280, h: 370 });
  });

  test("opened, all of the land is on the screen, whatever its shape", () => {
    for (const [w, h] of [[1280, 720], [390, 844], [3440, 1440]]) {
      const zoom = wholeZoom({ x: 0, y: 0, w: 9300, h: 8100 }, w, h, 40);
      expect(9300 * zoom).toBeLessThanOrEqual(w - 80 + 0.001);
      expect(8100 * zoom).toBeLessThanOrEqual(h - 80 + 0.001);
    }
    expect(wholeZoom({ x: 0, y: 0, w: 0, h: 0 }, 100, 100, 10)).toBe(1);
  });

  test("a border's corners are rounded, but not where three borders meet", () => {
    const west: Array<[number, number]> = [[0, 0], [100, 0], [100, 100], [0, 100]], east: Array<[number, number]> = [[100, 0], [200, 0], [200, 100], [100, 100]];
    const sharp = meetings([[west], [east]]);
    expect([...sharp].sort()).toEqual(["100,0", "100,100"]);
    const bends = rounded(west, 10, sharp);
    expect(bends[0]).toEqual({ at: [0, 0], from: [0, 10], to: [10, 0] });
    expect(bends[1]).toEqual({ at: [100, 0], from: [100, 0], to: [100, 0] });
    // a side shorter than two bends is shared by them
    expect(rounded(west, 90, new Set())[0]).toEqual({ at: [0, 0], from: [0, 50], to: [50, 0] });
    // the border two zones share is the same curve, whichever way round each goes
    const there = rounded([[0, 0], [50, 20], [100, 0]], 10, new Set())[1], back = rounded([[100, 0], [50, 20], [0, 0]], 10, new Set())[1];
    expect(there.from).toEqual(back.to);
    expect(there.to).toEqual(back.from);
  });

  describe("where two zones run side by side", () => {
    type Ring = Array<[number, number]>;
    const has = (ring: readonly (readonly number[])[], at: number[]) => ring.some((other) => String(other) === String(at));

    test("both take the border with the most corners, each its own way round", () => {
      const west: Ring = [[0, 0], [100, 0], [100, 100], [0, 100]], east: Ring = [[100, 0], [200, 0], [200, 100], [100, 100], [108, 50]];
      const [[one], [two]] = sharedBorders([[west], [east]], 20);
      expect(one).toEqual([[100, 0], [108, 50], [100, 100], [0, 100], [0, 0]]);
      expect(two).toEqual([[100, 0], [200, 0], [200, 100], [100, 100], [108, 50]]);
      // with one line there is no spot left where the two come apart
      expect(has(west, [108, 50])).toBe(false);
    });

    test("borders further apart than that are two borders, such as two coasts of an island", () => {
      const west: Ring = [[0, 0], [100, 0], [100, 100], [0, 100]], east: Ring = [[100, 0], [200, 0], [200, 100], [100, 100]];
      const [[one], [two]] = sharedBorders([[west], [east]], 20);
      for (const [ring, from] of [[one, west], [two, east]] as const) {
        expect(ring).toHaveLength(4);
        for (const at of from) expect(has(ring, at)).toBe(true);
      }
    });

    test("a border that passes by the corner two others share goes through it", () => {
      const top: Ring = [[0, 0], [100, 0], [100, 50], [0, 50]], left: Ring = [[0, 50], [50, 54], [50, 100], [0, 100]], right: Ring = [[50, 54], [100, 50], [100, 100], [50, 100]];
      // also when the other two are close enough to go through its corners: only one of the three may move
      for (const within of [20, 60]) {
        const [[one], [two], [three]] = sharedBorders([[top], [left], [right]], within);
        expect(one).toHaveLength(5);
        expect(has(one, [50, 54])).toBe(true);
        expect(two).toHaveLength(4);
        expect(three).toHaveLength(4);
      }
    });

    test("a zone that touches no other is left as it is", () => {
      const island: Ring = [[0, 0], [10, 0], [10, 10]];
      expect(sharedBorders([[island]], 20)).toEqual([[island]]);
    });
  });

  test("the map's sides fade before the land starts", () => {
    const land = { x: 408, y: 1024, w: 9368, h: 8208 }, fades = shoreFades(land, 10240, 10240);
    expect(fades.left).toBeGreaterThan(200);
    expect(fades.left).toBeLessThan(408);
    expect(fades.right).toBeLessThan(464);
    expect(fades.top).toBe(400);
    expect(shoreFades({ x: 0, y: -5, w: 100, h: 100 }, 100, 100)).toEqual({ left: 0, top: 0, right: 0, bottom: 4 });
  });

  test("a cave map's rock is its black px, and nothing a cave is made of", () => {
    expect(rockShare(4, 4, 4)).toBe(1);
    for (const cave of [[92, 68, 50], [255, 128, 50], [96, 110, 40], [60, 66, 66], [255, 255, 255]]) expect(rockShare(cave[0], cave[1], cave[2])).toBe(0);
    // a px half rock and half floor is partly clear, so a cave's edge is soft
    expect(rockShare(16, 14, 12)).toBeGreaterThan(0);
    expect(rockShare(16, 14, 12)).toBeLessThan(1);
  });

  test("a side that fits is centered, a longer one is held near its ends", () => {
    expect(heldAxis(9999, 100, 200, 1000, 1, 40)).toBe(200);
    expect(heldAxis(-50, 0, 5000, 1000, 1, 40)).toBe(460);
    expect(heldAxis(99999, 0, 5000, 1000, 1, 40)).toBe(4540);
    expect(heldAxis(2500, 0, 5000, 1000, 1, 40)).toBe(2500);
  });

  test("the real tiles come in from far to close, and never go back", () => {
    expect(realness(0.05)).toBe(0);
    expect(realness(1)).toBe(1);
    const steps = [0.1, 0.2, 0.3, 0.4, 0.5].map((zoom) => realness(zoom));
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
  });

  test("levels are said in words, and nothing where there are none", () => {
    expect([levelWords([1, 18]), levelWords([50, 50]), levelWords([7]), levelWords(undefined), levelWords([]), levelWords(["a", 3])])
      .toEqual(["Level 1 to 18", "Level 50", "Level 7", "", "", ""]);
  });
});

describe("the names on the world map", () => {
  test("a name goes beside its mark, on the side with room, and nowhere when there is none", () => {
    const taken: Box[] = [];
    const aligns = Array.from({ length: 4 }, () => { const spot = besideMark(100, 100, 5, 60, 14, taken)!; taken.push(spot.box); return spot.align; });
    expect(aligns).toEqual(["left", "right", "center", "center"]);
    for (const a of taken) for (const b of taken) if (a !== b) expect(overlaps(a, b)).toBe(false);
    expect(besideMark(100, 100, 5, 60, 14, taken)).toBeNull();
  });

  test("a zone's name moves off a town in its middle, and stays in the zone", () => {
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= 4000 && y <= 4000;
    const middle = { x: 2000, y: 2000 };
    expect(zoneNameSpot(middle, 0.1, 120, 34, inside, [])).toEqual(middle);
    const spot = zoneNameSpot(middle, 0.1, 120, 34, inside, [{ x: 2000, y: 2000, weight: 40 }]);
    expect(Math.abs(spot.x - 2000) * 0.1 >= 60 || Math.abs(spot.y - 2000) * 0.1 >= 17).toBe(true);
    expect(inside(spot.x, spot.y)).toBe(true);
  });

  test("a zone's name is off the name of the zone beside it", () => {
    const other = { x: 2000, y: 2000, width: 120 }, spot = zoneNameSpot({ x: 2100, y: 2050 }, 0.1, 120, 34, () => true, [], [other]);
    expect(Math.abs(spot.x - other.x) * 0.1 >= 120 || Math.abs(spot.y - other.y) * 0.1 >= 34).toBe(true);
  });
});

test("a picture of the map's shape fits at any size, another shape does not", () => {
  const map = { width: 163840, height: 163840 };
  expect(pictureFits({ width: 2048, height: 2048 }, map)).toBe(true);
  expect(pictureFits({ width: 2048, height: 2040 }, map)).toBe(true);
  expect(pictureFits({ width: 1920, height: 1080 }, map)).toBe(false);
});

test("deep and shallow water is water; grass, sand, snow, stone and roads are not", () => {
  for (const [r, g, b] of [[41, 66, 116], [52, 92, 152], [70, 130, 180]]) expect(waterShare(r, g, b)).toBe(1);
  for (const [r, g, b] of [[58, 97, 28], [32, 69, 21], [226, 186, 110], [235, 244, 250], [88, 65, 45], [100, 95, 110], [0, 0, 0]]) expect(waterShare(r, g, b)).toBe(0);
});

describe("the halls of a map without zones", () => {
  /** A picture drawn in text, 2 px a tile: "#" is black, "." the floor. */
  const picture = (rows: string[]) => {
    const px = new Uint8ClampedArray(rows.length * rows[0].length * 4);
    rows.join("").split("").forEach((c, i) => px.set(c === "#" ? [4, 4, 4, 255] : [100, 60, 200, 255], i * 4));
    return px;
  };
  const rows = [
    "########",
    "########",
    "##....##",
    "##.#..##",
    "###...##",
    "##....##",
    "########",
    "########",
  ];

  test("the rock is cleared with the black that joins it, and black inside the halls stays", () => {
    const px = picture(rows), clear = (x: number, y: number) => px[(y * 8 + x) * 4 + 3] === 0;
    clearRock(px, 8, 8, 2, 1.5);
    expect(clear(0, 0)).toBe(true);
    expect(clear(2, 4)).toBe(true); // the black corner of a tile beside the rock
    expect(clear(3, 3)).toBe(false); // black on its own in the floor
    // what is left is lit, and never past white
    expect([...px.subarray((2 * 8 + 2) * 4, (2 * 8 + 2) * 4 + 4)]).toEqual([150, 90, 255, 255]);
  });

  test("the part that is drawn is the halls alone, and there is none of a picture that is all rock", () => {
    const px = picture(rows), rock = picture(["####", "####"]);
    clearRock(px, 8, 8, 2, 1);
    clearRock(rock, 4, 2, 2, 1);
    expect(drawnPart(px, 8, 8)).toEqual({ x: 2, y: 2, w: 4, h: 4 });
    expect(drawnPart(rock, 4, 2)).toBeNull();
  });

  test("a cave has rock in it, a place under the open sky has not, and what is clear does not count", () => {
    expect(hasRock(picture(rows))).toBe(true);
    const snow = new Uint8ClampedArray(400).fill(240);
    expect(hasRock(snow)).toBe(false);
    snow.fill(0, 0, 200); // clear, as away from a dungeon's halls
    expect(hasRock(snow)).toBe(false);
  });
});

describe("a dungeon's name", () => {
  test("is always given a place: over its mark, else where it covers least", () => {
    expect(nameRound(100, 100, 9, 60, []).box.bottom).toBe(88);
    const over = { left: 60, right: 140, top: 60, bottom: 90 };
    expect(nameRound(100, 100, 9, 60, [over]).box.top).toBe(112);
    const under = { left: 60, right: 140, top: 110, bottom: 140 }, everything = { left: 0, right: 300, top: 0, bottom: 300 };
    expect(nameRound(100, 100, 9, 60, [over, under]).x).toBeGreaterThan(130);
    expect(nameRound(100, 100, 9, 60, [everything]).x).toBe(100);
  });
});
