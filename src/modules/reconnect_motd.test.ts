import { expect, test } from "bun:test";
import { builtFiles, isNewerBuild, isNewMotd } from "../webserver/public/js/core/reconnect.ts";

test("a guild's message of the day is shown once, and again only when it changed", () => {
  expect(isNewMotd("Guild Message of the Day: Raid at eight")).toBe(true);
  expect(isNewMotd("Guild Message of the Day: Raid at eight")).toBe(false);
  expect(isNewMotd("Guild Message of the Day: No raid today")).toBe(true);
  expect(isNewMotd("Guild Message of the Day: No raid today")).toBe(false);
});

test("a page is an older client when the one served now names other built files", () => {
  const page = (script: string, style = "chunk-aa.css") => `<head><link rel="stylesheet" href="/${style}"><link rel="icon" href="/favicon.ico"><script defer src="/${script}"></script></head>`;
  expect(builtFiles(page("chunk-1x.js"))).toEqual(["chunk-aa.css", "chunk-1x.js"]);
  const open = ["/chunk-aa.css", "https://game.example/chunk-1x.js", "/favicon.ico"];
  expect(isNewerBuild(page("chunk-1x.js"), open)).toBe(false);
  expect(isNewerBuild(page("chunk-2x.js"), open)).toBe(true);
  expect(isNewerBuild(page("chunk-1x.js", "chunk-bb.css"), open)).toBe(true);
  // (a page that names none, such as an error page, says nothing)
  expect(isNewerBuild("<h1>Bad gateway</h1>", open)).toBe(false);
});
