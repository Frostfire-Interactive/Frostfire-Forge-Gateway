// Serves the map render test's page: the game's own canvases (game.html) and styles (game.css) with the harness
// (harness.ts, or another page of this folder) bundled for the browser, on a free port of this machine.
import { readFileSync } from "node:fs";
import { join, normalize, resolve } from "node:path";

const PUBLIC = join(import.meta.dir, "../../webserver/public");

/** The values the gateway's transpiler puts in the client's __VAR.<NAME>__ placeholders when none is set (transpiler.ts). */
const PLACEHOLDERS: Record<string, string> = {
  "__VAR.GATEWAY_PORT__": "9999",
  "__VAR.VERSION__": "",
  "__VAR.GATEWAY_ENABLED__": "true",
  "__VAR.GATEWAY_URL__": "http://localhost:9999",
  "__VAR.PLAYER_Z_INDEX__": "4",
  "__VAR.ASSET_SERVER_URL__": "http://localhost:8000",
  "__VAR.GAME_WT_CERT_HASH__": "",
};

/** The game's canvas stack: the run of <canvas> lines in game.html around #game, in their order. */
export function gameCanvases(html: string): string {
  const lines = html.split(/\r?\n/);
  const at = lines.findIndex((line) => /<canvas id="game"/.test(line));
  if (at < 0) throw new Error('game.html has no <canvas id="game">: the map render test cannot build the page');
  let from = at, to = at;
  while (from > 0 && /^\s*<canvas id="[^"]+"[^>]*><\/canvas>\s*$/.test(lines[from - 1])) from--;
  while (to < lines.length - 1 && /^\s*<canvas id="[^"]+"[^>]*><\/canvas>\s*$/.test(lines[to + 1])) to++;
  return lines.slice(from, to + 1).map((line) => line.trim()).join("\n");
}

export async function bundleHarness(entry = "harness.ts"): Promise<string> {
  const built = await Bun.build({ entrypoints: [resolve(import.meta.dir, entry)], target: "browser", format: "esm" });
  if (!built.success) throw new Error(`The map render harness did not bundle:\n${built.logs.map(String).join("\n")}`);
  let code = await built.outputs[0].text();
  for (const [key, value] of Object.entries(PLACEHOLDERS)) code = code.replaceAll(key, value);
  return code;
}

export async function startHarness(port = 0, entry = "harness.ts"): Promise<{ url: string; stop(): void }> {
  const code = await bundleHarness(entry);
  const canvases = gameCanvases(readFileSync(join(PUBLIC, "game.html"), "utf8"));
  const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Map render test</title>
<link rel="stylesheet" href="/css/game.css">
</head>
<body>
${canvases}
<script type="module" src="/harness.js"></script>
</body>
</html>`;
  const server = Bun.serve({
    port,
    hostname: "127.0.0.1",
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/") return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
      if (path === "/harness.js") return new Response(code, { headers: { "content-type": "text/javascript; charset=utf-8" } });
      // (the stylesheet and what it loads: only from the public css folder)
      const file = normalize(join(PUBLIC, path));
      if (path.startsWith("/css/") && file.startsWith(join(PUBLIC, "css"))) return new Response(Bun.file(file));
      return new Response("Not found", { status: 404 });
    },
  });
  return { url: `http://127.0.0.1:${server.port}/`, stop: () => server.stop(true) };
}
