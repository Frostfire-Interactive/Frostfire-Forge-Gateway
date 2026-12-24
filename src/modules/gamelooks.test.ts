import { describe, expect, test } from "bun:test";
import { healerName, iconColor, setGameLooks, zoneColor, zoneKindColors } from "../webserver/public/js/core/gamelooks";

describe("the names and colors the server gives the client", () => {
  test("are taken as they are sent, and one that is not a color is left out", () => {
    setGameLooks({ healerName: "Grave Warden", icons: { house: "#112233", cave: "red" }, zoneKinds: { forest: "#3f7440", swamp: 5 } });
    expect(healerName()).toBe("Grave Warden");
    expect(iconColor("house")).toBe("#112233");
    expect(iconColor("cave")).toBe("#112233");
    expect(zoneKindColors()).toEqual({ forest: "#3f7440" });
  });

  test("a zone has its own color, else its kind's, else none", () => {
    setGameLooks({ zoneKinds: { forest: "#3f7440" } });
    expect(zoneColor({ kind: "forest", color: "#abcdef" })).toBe("#abcdef");
    expect(zoneColor({ kind: "forest", color: "green" })).toBe("#3f7440");
    expect(zoneColor({ kind: "forest" })).toBe("#3f7440");
    expect(zoneColor({ kind: "constructor" })).toBeUndefined();
    expect(zoneColor({})).toBeUndefined();
  });

  test("a server that sends none leaves the last ones", () => {
    setGameLooks({ healerName: "Grave Warden" });
    setGameLooks(undefined);
    expect(healerName()).toBe("Grave Warden");
  });
});
