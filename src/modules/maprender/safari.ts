// Safari for the map render test, driven over WebDriver by safaridriver (macOS only). Safari's remote automation must be
// on first: `sudo safaridriver --enable` (the release workflow does this on its macOS runner).
import { existsSync } from "node:fs";
import type { PageDriver } from "./driver";

const VIEWPORT = { width: 1024, height: 768 };

/** safaridriver's path on this machine, or null where there is none (anything but macOS). */
export function findSafariDriver(): string | null {
  if (process.platform !== "darwin") return null;
  return Bun.which("safaridriver") ?? (existsSync("/usr/bin/safaridriver") ? "/usr/bin/safaridriver" : null);
}

async function freePort(): Promise<number> {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port!;
  probe.stop(true);
  return port;
}

export async function launchSafari(path: string): Promise<PageDriver> {
  const port = await freePort();
  const driver = Bun.spawn([path, "--port", String(port)], { stdout: "ignore", stderr: "pipe" });
  const base = `http://127.0.0.1:${port}`;

  const call = async (method: string, route: string, body?: object): Promise<any> => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const reply: any = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`safaridriver ${method} ${route}: ${reply?.value?.error ?? response.status} ${reply?.value?.message ?? ""}`);
    return reply.value;
  };

  // (it takes a moment to listen)
  let session: string | null = null;
  const deadline = Date.now() + 20_000;
  let last: unknown = null;
  while (!session && Date.now() < deadline) {
    try {
      session = (await call("POST", "/session", { capabilities: { alwaysMatch: { browserName: "safari" } } })).sessionId;
    } catch (error) {
      last = error;
      await Bun.sleep(250);
    }
  }
  if (!session) {
    driver.kill();
    throw new Error(`Could not start a Safari session (is remote automation on? sudo safaridriver --enable): ${String(last)}`);
  }
  await call("POST", `/session/${session}/window/rect`, { x: 0, y: 0, ...VIEWPORT }).catch(() => undefined);

  return {
    name: "Safari",
    async open(url) {
      await call("POST", `/session/${session}/url`, { url });
    },
    async evaluate<T>(expression: string): Promise<T> {
      // (execute/sync waits for a promise the script returns)
      return (await call("POST", `/session/${session}/execute/sync`, { script: `return (${expression});`, args: [] })) as T;
    },
    async screenshot() {
      return `data:image/png;base64,${await call("GET", `/session/${session}/screenshot`)}`;
    },
    async close() {
      await call("DELETE", `/session/${session}`).catch(() => undefined);
      driver.kill();
    },
  };
}
