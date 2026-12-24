import { describe, expect, test } from "bun:test";
import { setGameLooks } from "../webserver/public/js/core/gamelooks";
import { swirlColor, swirlHue, swirlInk } from "../webserver/public/js/core/mapswirl";

const blue = swirlHue("#1448be"), green = swirlHue("#0e7a2c");

describe("the swirl of a dungeon on the maps", () => {
  test("is blue all over, with a bright eye", () => {
    const [r0, , b0] = swirlColor(0, 0, blue);
    expect(r0).toBeGreaterThan(200);
    expect(b0).toBeGreaterThan(240);
    for (let turn = 0; turn < 6.28; turn += 0.2) {
      const [r, g, b] = swirlColor(0.9, turn, blue);
      expect(b).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(r);
    }
  });

  test("is green for a green color", () => {
    for (let turn = 0; turn < 6.28; turn += 0.2) {
      const [r, g, b] = swirlColor(0.9, turn, green);
      expect(g).toBeGreaterThan(b);
      expect(g).toBeGreaterThan(r);
    }
  });

  test("has arms: round one circle it goes from light to dark twice", () => {
    let turns = 0;
    const light = (i: number) => swirlColor(0.7, (i / 90) * Math.PI * 2, blue)[0] > 70;
    for (let i = 0; i < 90; i++) if (light(i) !== light((i + 1) % 90)) turns++;
    expect(turns).toBe(4);
  });

  test("its shades are those of its color: near the ones first drawn by hand, gray for a gray, and never past white", () => {
    const near = (color: number[], hand: number[]) => color.every((c, i) => Math.abs(c - hand[i]!) <= 10);
    expect(near(blue.light, [165, 215, 255])).toBe(true);
    expect(near(blue.eye, [240, 248, 255])).toBe(true);
    expect(near(green.light, [160, 255, 178])).toBe(true);
    expect(near(green.eye, [240, 255, 243])).toBe(true);
    const gray = swirlHue("#808080").light;
    expect(new Set(gray).size).toBe(1);
    for (const color of ["#000000", "#ffffff", "#ff0000", "#ffff00", "#00ffff", "#ff00ff"]) {
      const { light, eye, glow } = swirlHue(color);
      for (const c of [...light, ...eye]) expect(c >= 0 && c <= 255).toBe(true);
      expect(glow).not.toContain("NaN");
    }
  });

  test("a name beside a swirl follows the game's color for dungeons and for raids", () => {
    setGameLooks({ icons: { dungeon: "#1448be", raid: "#0e7a2c" } });
    const before = swirlInk(true);
    expect(swirlInk(false)).not.toBe(before);
    setGameLooks({ icons: { dungeon: "#1448be", raid: "#be1414" } });
    expect(swirlInk(true)).not.toBe(before);
  });
});
