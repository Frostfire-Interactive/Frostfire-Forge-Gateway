import { expect, test } from "bun:test";
import { TILE_VS as desktop } from "../webserver/public/js/core/glmap/shaders";
import { TILE_VS as mobile } from "../webserver/public/js/core/glmap-mobile/shaders";

// At a zoom of 1.5 every third row of screen pixels has its centre exactly between two pixels of the art. The two triangles a
// chunk is drawn as round that differently, which showed as a faint triangle on even ground. So the art is read a hair
// beside the pixel's centre, while the chunk itself stays where it is.
for (const [name, source] of [["desktop", desktop], ["mobile", mobile]] as const) {
  test(`the ${name} map reads the art beside pixel centres and leaves the chunk in place`, () => {
    const nudge = Number(/SAMPLE_NUDGE = vec2\(([\d.]+)\)/.exec(source)?.[1]);
    expect(source).toContain("vLocal = corner + SAMPLE_NUDGE;");
    expect(source).toContain("((uOrigin + corner) * uScale + uTranslate)");
    // more than the rounding of positions far out in a world (1/64 pixel at 100,000), and too little to skip to the next
    // pixel of the art at any zoom there is
    expect(nudge).toBeGreaterThan(1 / 64);
    for (const zoom of [1, 1.25, 1.5, 1.6, 2, 2.4, 3, 4]) for (let k = 0; k < 120; k++) {
      const at = (k + 0.5) / zoom, off = Math.abs(at + nudge - Math.round(at + nudge));
      expect(off).toBeGreaterThan(1 / 64);
      expect(Math.floor(at + nudge)).toBe(Math.floor(at + 1e-9));
    }
  });
}
