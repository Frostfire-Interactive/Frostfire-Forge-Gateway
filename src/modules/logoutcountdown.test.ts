import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { logoutCloseMode } from "../webserver/public/js/core/logoutcountdown";

test("the reason of a close tells a logout from a lost connection", () => {
  expect(logoutCloseMode("Change character")).toBe("character");
  expect(logoutCloseMode("Player logout")).toBe("logout");
  expect(logoutCloseMode("switch")).toBeNull();
  expect(logoutCloseMode("")).toBeNull();
});

test("a close after a logout goes where the logout goes, before any reconnect", () => {
  const source = readFileSync(new URL("../webserver/public/js/core/socket.ts", import.meta.url), "utf8");
  const close = source.slice(source.indexOf("async function handleSocketClose"), source.indexOf("function clearMapEntities"));
  expect(close.indexOf("logoutCloseMode(parsed.reason)")).toBeGreaterThan(-1);
  expect(close.indexOf("logoutCloseMode(parsed.reason)")).toBeLessThan(close.indexOf("attemptReconnect"));
});
