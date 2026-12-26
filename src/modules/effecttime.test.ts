import { expect, test } from "bun:test";
import { descriptionLines, withEndTimes } from "../webserver/public/js/core/effecttime.ts";
import { frameEffects } from "../webserver/public/js/core/frameeffects.ts";

test("an effect ends when its time is up, a permanent one never", () => {
  const [timed, look] = withEndTimes([
    { id: "a", kind: "modifier", remaining: 4 },
    { id: "b", kind: "look", permanent: true, remaining: 0, particles: ["spark"] },
  ], 1000, () => [{ name: "spark" }]);
  expect(timed.endTime).toBe(5000);
  expect(look.endTime > 1e15).toBe(true);
  expect(look.particles).toEqual([{ name: "spark" }]);
  expect("particles" in timed).toBe(false);
});

test("a permanent debuff stands last under the target frame", () => {
  const debuffs = withEndTimes([
    { id: "p", spell: "p", isDebuff: true, permanent: true }, { id: "q", spell: "q", isDebuff: true, permanent: true }, { id: "t", spell: "t", isDebuff: true, remaining: 3 },
  ], 0);
  expect(frameEffects(debuffs, true, 0, () => "").map((d) => [d.id, d.seconds])).toEqual([["t", 3], ["p", Infinity], ["q", Infinity]]);
});

test("a description is one line or several", () => {
  expect(descriptionLines("one")).toEqual(["one"]);
  expect(descriptionLines(["one", "", "two"])).toEqual(["one", "two"]);
  expect(descriptionLines(undefined)).toEqual([]);
});
