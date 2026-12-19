import { expect, test } from "bun:test";
import { regionReady } from "./blockroute";

test("a region is up when none of its live nodes says it is not; nodes that do not say count as up", () => {
  const now = 100_000;
  const node = (regionId: string, nodeId: string, clusterReady?: boolean, lastHeartbeat = now) => ({ regionId, nodeId, lastHeartbeat, clusterReady });
  expect(regionReady([node("r", "n1", true), node("r", "n2", true)], "r", now, 30_000)).toBe(true);
  expect(regionReady([node("r", "n1", true), node("r", "n2", false)], "r", now, 30_000)).toBe(false);
  expect(regionReady([node("r", "n1"), node("r", "n2")], "r", now, 30_000)).toBe(true);
  // Another region's node, or one whose heartbeat stopped, does not hold this one.
  expect(regionReady([node("r", "n1", true), node("x", "n9", false)], "r", now, 30_000)).toBe(true);
  expect(regionReady([node("r", "n1", true), node("r", "n2", false, now - 60_000)], "r", now, 30_000)).toBe(true);
  expect(regionReady([], "r", now, 30_000)).toBe(true);
});

test("wiring: the gateway keeps each node's clusterReady and holds the realm's logins on it", async () => {
  const source = await Bun.file(new URL("./server.ts", import.meta.url)).text();
  expect(source).toContain(`(realm) => regionReady(gameServers.values(), realm, Date.now(), config.serverTimeout),`);
  expect(source.split(`if (typeof clusterReady === "boolean") server.clusterReady = clusterReady;`).length - 1).toBe(2);
});
