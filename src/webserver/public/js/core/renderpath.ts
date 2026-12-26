const KEPT = "renderer";

/** The renderer asked for in the page's address (?renderer=...), or null. The tab keeps it until another is asked for: the way
 *  through login, realm and character leads to an address without it. */
export function askedRenderer(search = window.location.search, kept: Pick<Storage, "getItem" | "setItem"> = window.sessionStorage): string | null {
  const asked = new URLSearchParams(search).get("renderer");
  try {
    if (!asked) return kept.getItem(KEPT);
    kept.setItem(KEPT, asked);
  } catch {
    // (no storage: the address alone says it)
  }
  return asked;
}

/** Whether this is a phone or tablet, by what it calls itself. ?renderer=mobile has a computer taken for one. */
export function isPhone(asked: string | null, device: { userAgent?: string; maxTouchPoints?: number }): boolean {
  if (asked === "mobile") return true;
  const name = device.userAgent || "";
  // (an iPad calls itself a Mac, which has no screen to touch)
  return /iPhone|iPad|iPod|Android/i.test(name) || (/Macintosh/i.test(name) && (device.maxTouchPoints || 0) > 1);
}

const asked: string | null = (() => {
  try {
    return askedRenderer();
  } catch {
    return null;
  }
})();

/** Phones draw the world as computers do. Their graphics cards are helped in how the map is drawn (glmap/shaders.ts), and less is
 *  kept in their memory (map.ts). */
export const PHONE: boolean = isPhone(asked, typeof navigator === "undefined" ? {} : navigator);

/** Whether the graphics card draws the whole world (glworld), by way of WebGPU or WebGL. With ?renderer=desktop a 2D canvas does, on which the world goes along in whole
 *  pixels. */
export const drawsByWebgl = (asked: string | null): boolean => asked !== "desktop";

/** Whether this is Safari, or another browser made of it, by what it calls itself. */
export const isWebkit = (userAgent = ""): boolean => /AppleWebKit/i.test(userAgent) && !/Chrom(e|ium)\//i.test(userAgent);

/** Whether the graphics card is reached by way of WebGPU. Where the browser or the card does not have it, WebGL steps in
 *  (glmap/context.ts), as it does with ?renderer=webgl.
 *  Phones, tablets and Safari begin with WebGL: theirs says that it is there and may then draw nothing, without an error that
 *  WebGL could step in for. ?renderer=webgpu has them use it all the same. */
export const drawsByWebgpu = (asked: string | null, device: { userAgent?: string; maxTouchPoints?: number }): boolean =>
  asked === "webgpu" || (asked !== "webgl" && drawsByWebgl(asked) && !isPhone(asked, device) && !isWebkit(device.userAgent));

export const WEBGPU_RENDERER: boolean = drawsByWebgpu(asked, typeof navigator === "undefined" ? {} : navigator);

export const WEBGL_RENDERER: boolean = drawsByWebgl(asked);

/** The address of this page with another renderer asked for. */
export function addressFor(renderer: string, address: string): string {
  const url = new URL(address);
  url.searchParams.set("renderer", renderer);
  return url.href;
}

/** Loads the page anew with a renderer that asks less, which the tab then keeps: a canvas that was drawn on one way cannot be drawn
 *  on another. */
export function fallBackTo(renderer: "webgl" | "desktop", why: string): void {
  console.warn(`${why}: the world is drawn with ${renderer === "webgl" ? "WebGL" : "a 2D canvas"} from now on`);
  window.location.replace(addressFor(renderer, window.location.href));
}
