import { expect, test } from "bun:test";
import { directionsOf } from "../webserver/public/js/core/facing.ts";
import { facingDirections, facingForm } from "../webserver/public/js/core/particlefacing.ts";

// The particle editor's position by facing: what the form shows for what is stored, and the other way round.

test("a particle with no positions by facing uses the normal one for every way, and stores nothing", () => {
  for (const stored of [undefined, null, {}]) {
    const form = facingForm(directionsOf(stored));
    expect(Object.values(form).map((way) => way.mode)).toEqual(["normal", "normal", "normal", "normal"]);
    expect(facingDirections(form)).toBeNull();
  }
});

test("a place of its own, not shown and the normal position come back as they were stored", () => {
  const stored = { up: null, left: { x: -3, y: -20.5 }, right: { x: 3, y: -20.5 } };
  const form = facingForm(directionsOf(stored));
  expect([form.up.mode, form.down.mode, form.left]).toEqual(["hidden", "normal", { mode: "own", x: -3, y: -20.5 }]);
  expect(facingDirections(form)).toEqual(stored);
});

test("an emptied number is 0", () => {
  const form = facingForm(null);
  form.down = { mode: "own", x: null, y: 4 };
  expect(facingDirections(form)).toEqual({ down: { x: 0, y: 4 } });
});
