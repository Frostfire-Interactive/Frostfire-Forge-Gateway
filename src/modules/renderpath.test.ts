import { expect, test } from "bun:test";

// (the module looks at the page as it loads)
const browser = globalThis as any;
browser.window ??= {};
browser.window.location ??= { search: "" };
const { addressFor, askedRenderer, drawsByWebgl, drawsByWebgpu, isPhone, isWebkit } = await import("../webserver/public/js/core/renderpath.ts");

const storage = () => { const kept = new Map<string, string>(); return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) }; };

test("the renderer asked for is kept on the way through login, until another is asked for", () => {
  const tab = storage();
  expect(askedRenderer("", tab)).toBeNull();
  expect(askedRenderer("?renderer=webgl", tab)).toBe("webgl");
  expect(askedRenderer("", tab)).toBe("webgl");
  expect(askedRenderer("?renderer=desktop", tab)).toBe("desktop");
  expect(askedRenderer("", tab)).toBe("desktop");
  expect(askedRenderer("?renderer=webgl", storage())).toBe("webgl");
});

test("computers and phones have the graphics card draw the world unless the 2D canvas is asked for", () => {
  for (const asked of [null, "webgpu", "webgl", "mobile"]) expect(drawsByWebgl(asked)).toBe(true);
  expect(drawsByWebgl("desktop")).toBe(false);
});

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const WEBGL_FIRST = {
  "an iPhone": { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 },
  "Chrome on an iPhone": { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.0.0 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 },
  "Edge on an iPhone": { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_3_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/158.0.4370.33 Version/27.0 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 },
  "an iPad": { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15", maxTouchPoints: 5 },
  "Safari on a Mac": { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15", maxTouchPoints: 0 },
  "an Android phone": { userAgent: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36", maxTouchPoints: 5 },
};

test("computers do so by WebGPU unless something else is asked for", () => {
  const computers = [CHROME, CHROME.replace("Windows NT 10.0; Win64; x64", "Macintosh; Intel Mac OS X 10_15_7"), `${CHROME} Edg/158.0.0.0`, "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0"];
  for (const userAgent of computers) {
    expect(isWebkit(userAgent)).toBe(false);
    for (const asked of [null, "webgpu"]) expect(drawsByWebgpu(asked, { userAgent })).toBe(true);
    for (const asked of ["webgl", "desktop", "mobile"]) expect(drawsByWebgpu(asked, { userAgent })).toBe(false);
  }
});

for (const [name, device] of Object.entries(WEBGL_FIRST)) {
  test(`${name} begins with WebGL, and uses WebGPU only when asked to`, () => {
    expect(drawsByWebgpu(null, device)).toBe(false);
    expect(drawsByWebgpu("webgpu", device)).toBe(true);
  });
}

test("falling back asks for the other renderer in the address, in place of the one that failed", () => {
  expect(addressFor("webgl", "https://localhost/game")).toBe("https://localhost/game?renderer=webgl");
  expect(addressFor("webgl", "https://localhost/game?renderer=webgpu&a=1")).toBe("https://localhost/game?renderer=webgl&a=1");
});

test("a phone or tablet is known by what it calls itself, and a computer can be taken for one", () => {
  expect(isPhone(null, { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/143.0" })).toBe(true);
  expect(isPhone(null, { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_4 like Mac OS X)" })).toBe(true);
  expect(isPhone(null, { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 })).toBe(true);
  expect(isPhone(null, { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 })).toBe(false);
  // (a laptop with a touch screen)
  expect(isPhone(null, { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", maxTouchPoints: 10 })).toBe(false);
  expect(isPhone("mobile", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" })).toBe(true);
  expect(isPhone(null, {})).toBe(false);
});

test("without storage the address alone says it", () => {
  const none = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
  expect(askedRenderer("?renderer=webgl", none)).toBe("webgl");
  expect(askedRenderer("", none)).toBeNull();
});
