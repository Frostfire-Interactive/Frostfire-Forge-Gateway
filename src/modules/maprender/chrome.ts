// Headless Chrome (or Edge) for the map render test, driven over the DevTools protocol. It draws WebGL with SwiftShader,
// the software renderer, so it needs no graphics card: the same on a CI runner as on a desk.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PageDriver } from "./driver";

const VIEWPORT = { width: 1024, height: 768 };

/** Where Chrome is on this machine: CHROME_PATH if set, else the usual places on Windows, macOS and Linux; null if none. */
export function findChrome(): string | null {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    Bun.which("google-chrome"),
    Bun.which("google-chrome-stable"),
    Bun.which("chromium"),
    Bun.which("chromium-browser"),
  ];
  return candidates.find((path): path is string => !!path && existsSync(path)) ?? null;
}

/** The DevTools address Chrome writes to stderr once it listens ("DevTools listening on ws://..."). */
async function devtoolsAddress(stderr: ReadableStream<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  const reader = stderr.getReader();
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
    const found = text.match(/DevTools listening on (ws:\/\/\S+)/);
    if (found) {
      reader.releaseLock();
      return found[1];
    }
  }
  throw new Error(`Chrome did not open its DevTools port. It said:\n${text.slice(-2000)}`);
}

/** `card`: draws with the graphics card there is, not with SwiftShader. */
export async function launchChrome(path: string, card = false): Promise<PageDriver> {
  const profile = mkdtempSync(join(tmpdir(), "maprender-chrome-"));
  const args = [
    "--headless=new",
    ...(card ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]),
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
    "--force-device-scale-factor=1",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    // (as root, as in some CI containers, Chrome will not start sandboxed)
    ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
    "about:blank",
  ];
  const chrome = Bun.spawn([path, ...args], { stdout: "ignore", stderr: "pipe" });
  const cleanUp = () => {
    chrome.kill();
    // (Chrome lets go of its profile a moment after it exits)
    setTimeout(() => rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }), 500);
  };

  let socket: WebSocket;
  try {
    socket = new WebSocket(await devtoolsAddress(chrome.stderr));
    await new Promise((open, fail) => {
      socket.addEventListener("open", open, { once: true });
      socket.addEventListener("error", () => fail(new Error("Could not connect to Chrome's DevTools port")), { once: true });
    });
  } catch (error) {
    cleanUp();
    throw error;
  }

  let nextId = 1;
  const waiting = new Map<number, { done: (result: any) => void; fail: (error: Error) => void }>();
  const loaded = new Set<() => void>();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (message.method === "Page.loadEventFired") for (const done of loaded) done();
    const call = waiting.get(message.id);
    if (!call) return;
    waiting.delete(message.id);
    if (message.error) call.fail(new Error(`Chrome: ${message.error.message}`));
    else call.done(message.result);
  });
  const send = (method: string, params: object = {}, sessionId?: string): Promise<any> => {
    const id = nextId++;
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((done, fail) => waiting.set(id, { done, fail }));
  };

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const page = (method: string, params: object = {}) => send(method, params, sessionId);
  await page("Page.enable");
  await page("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor: 1, mobile: false });

  return {
    name: "Chrome",
    async open(url) {
      const load = new Promise<void>((done) => {
        const once = () => (loaded.delete(once), done());
        loaded.add(once);
      });
      const result = await page("Page.navigate", { url });
      if (result.errorText) throw new Error(`Chrome could not open ${url}: ${result.errorText}`);
      await load;
    },
    async evaluate<T>(expression: string): Promise<T> {
      const { result, exceptionDetails } = await page("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(`In the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      return result.value as T;
    },
    async screenshot() {
      const { data } = await page("Page.captureScreenshot", { format: "png" });
      return `data:image/png;base64,${data}`;
    },
    async close() {
      try {
        await send("Browser.close");
      } catch {
        // (it may be gone already)
      }
      socket.close();
      cleanUp();
    },
  };
}
