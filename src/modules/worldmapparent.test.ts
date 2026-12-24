import { beforeEach, describe, expect, test } from "bun:test";
import { partyPlacesDue, partyPlacesOn, setPartyPlaces, startPartyPlaces } from "../webserver/public/js/core/partyplaces.ts";
import { bossesOf, namedPlaces, parentMapOf, setWorldMap } from "../webserver/public/js/core/worldmapdata.ts";

test("a map says which world it is in, and holds only its own names", () => {
  setWorldMap({ map: "vault", places: [{ name: "Deepwell", x: 1, y: 2, size: "large" }], zones: true, picture: null, parent: "under" });
  expect([parentMapOf("vault.json"), namedPlaces("vault").length]).toEqual(["under", 1]);
  setWorldMap({ map: "over", places: [] });
  expect([parentMapOf("over"), parentMapOf("vault"), namedPlaces("vault").length]).toEqual([null, null, 0]);
});

test("a dungeon's bosses are held for its own map, and one sent again as dead is dead", () => {
  const boss = { name: "Old King", x: 10, y: 20, dead: false, sprite: null };
  setWorldMap({ map: "vault", bosses: [boss, { name: "nowhere" }] });
  expect(bossesOf("vault.json")).toEqual([boss]);
  setWorldMap({ map: "vault", bosses: [{ ...boss, dead: true }] });
  expect(bossesOf("vault")[0].dead).toBe(true);
  setWorldMap({ map: "over" });
  expect([bossesOf("vault"), bossesOf("over")]).toEqual([[], []]);
});

describe("the party on the world map", () => {
  beforeEach(startPartyPlaces);
  const ada = (x: number, map = "over") => ({ name: "Ada", spots: [{ map, x, y: 0 }] });

  test("asked for at once, then as often as the server says, and again when no answer comes", () => {
    expect(partyPlacesDue(1000)).toBe(true);
    expect(partyPlacesDue(1100)).toBe(false);
    setPartyPlaces({ members: [], every: 2000 }, 1200);
    expect([partyPlacesDue(3100), partyPlacesDue(3200), partyPlacesDue(8100), partyPlacesDue(8200)]).toEqual([false, true, false, true]);
  });

  test("turned off by the server: not asked again until the map is opened again", () => {
    setPartyPlaces({ members: [], every: 0 }, 0);
    expect(partyPlacesDue(1e9)).toBe(false);
    startPartyPlaces();
    expect(partyPlacesDue(1e9)).toBe(true);
  });

  test("each member on every map they are shown on, moving on smoothly, and put down at once after a jump", () => {
    setPartyPlaces({ members: [{ name: "Ada", spots: [{ map: "vault", x: 5, y: 5 }, { map: "under", x: 100, y: 0 }] }], every: 1000 }, 0);
    expect(partyPlacesOn("vault.json", 0)).toEqual([{ name: "Ada", x: 5, y: 5 }]);
    expect(partyPlacesOn("over", 0)).toEqual([]);
    setPartyPlaces({ members: [ada(200, "under")], every: 1000 }, 0);
    const moving = partyPlacesOn("under", 0.1)[0]!.x;
    expect(moving > 100 && moving < 200).toBe(true);
    setPartyPlaces({ members: [ada(90_000, "under")], every: 1000 }, 0);
    expect(partyPlacesOn("under", 0)[0]!.x).toBe(90_000);
    setPartyPlaces({ members: [], every: 1000 }, 0);
    expect(partyPlacesOn("under", 0)).toEqual([]);
  });
});
