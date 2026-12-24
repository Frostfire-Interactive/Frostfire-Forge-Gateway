import { describe, expect, test } from "bun:test";
import { showsHouses, townPinRadius, townsOf } from "../webserver/public/js/core/maptowns.ts";

const grid = (x: number, y: number, side: number, step: number) =>
  Array.from({ length: side * side }, (_, i) => ({ px: x + (i % side) * step, py: y + Math.floor(i / side) * step }));

describe("the towns of the world map", () => {
  test("houses near each other are one town, and one on its own a town of one", () => {
    const city = grid(500, 500, 7, 30), village = grid(900, 500, 3, 25), alone = [{ px: 50, py: 50 }];
    const towns = townsOf([...village, ...alone, ...city]);
    expect(towns.map((t) => t.houses.length).sort((a, b) => a - b)).toEqual([1, 9, 49]);
    const big = towns.find((t) => t.houses.length === 49)!;
    expect(big).toMatchObject({ x: 590, y: 590, apart: 30 });
    expect(towns.reduce((total, t) => total + t.houses.length, 0)).toBe(59);
    expect(townsOf([])).toEqual([]);
  });

  test("a thousand houses in a row of squares are found joined across the squares", () => {
    const row = Array.from({ length: 1000 }, (_, i) => ({ px: i * 39, py: 0 }));
    expect(townsOf(row)).toHaveLength(1);
    expect(townsOf(row.map((h) => ({ ...h, px: h.px * 2 })))).toHaveLength(1000);
  });

  test("a bigger town has a bigger pin, and opens up once its houses do not cover each other", () => {
    const sizes = [1, 5, 14, 90].map(townPinRadius);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(new Set(sizes).size).toBe(4);
    expect(showsHouses(30, 0.13, 16)).toBe(false);
    expect(showsHouses(30, 1, 19)).toBe(true);
  });
});
