import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatBytes, formatRate, HISTORY_SECONDS, NetStats, niceCeiling, PING_TIMEOUT_MS, PingMeter, RATE_SECONDS } from "../webserver/public/js/core/netstats";

const core = join(import.meta.dir, "..", "webserver", "public", "js", "core");
const read = (name: string) => readFileSync(join(core, name), "utf8").replace(/\r\n/g, "\n");

function clock(start = 1_000_000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe("network overlay stats", () => {
  test("packets are counted per second, in and out, with their sizes and how they came", () => {
    const c = clock();
    const stats = new NetStats(c.now);
    stats.received(40, "datagram");
    stats.received(60, "datagram");
    stats.received(100, "stream");
    stats.sent(20);
    c.advance(1000);
    const last = stats.history().at(-1)!;
    expect(last).toMatchObject({ inCount: 3, outCount: 1, inBytes: 200, outBytes: 20, datagrams: 2, stream: 1 });
    expect(stats.total()).toEqual({ inCount: 3, outCount: 1, inBytes: 200, outBytes: 20 });
  });

  test("the history is the last minute of whole seconds, oldest first, quiet seconds as zeros", () => {
    const c = clock();
    const stats = new NetStats(c.now);
    stats.received(10, "stream");
    c.advance(3000);
    stats.received(10, "stream");
    c.advance(1000);
    const history = stats.history();
    expect(history).toHaveLength(HISTORY_SECONDS);
    expect(history.map((s) => s.inCount).slice(-4)).toEqual([1, 0, 0, 1]);
    // The second under way is not shown until it is whole.
    stats.received(10, "stream");
    expect(stats.history().at(-1)!.inCount).toBe(1);
  });

  test("seconds older than the graph are dropped", () => {
    const c = clock();
    const stats = new NetStats(c.now);
    stats.received(10, "stream");
    c.advance((HISTORY_SECONDS + 5) * 1000);
    stats.received(10, "stream");
    c.advance(1000);
    expect(stats.history().reduce((total, s) => total + s.inCount, 0)).toBe(1);
    expect((stats as any).seconds.length).toBeLessThanOrEqual(HISTORY_SECONDS + 1);
  });

  test("rates are averaged over the last seconds, with the datagram share and average sizes", () => {
    const c = clock();
    const stats = new NetStats(c.now);
    for (let second = 0; second < RATE_SECONDS; second++) {
      stats.received(50, "datagram");
      stats.received(150, "stream");
      stats.sent(10);
      c.advance(1000);
    }
    const rates = stats.rates();
    expect(rates.inPerSecond).toBe(2);
    expect(rates.outPerSecond).toBe(1);
    expect(rates.inBytesPerSecond).toBe(200);
    expect(rates.outBytesPerSecond).toBe(10);
    expect(rates.datagramShare).toBe(0.5);
    expect(rates.averageInBytes).toBe(100);
    expect(rates.averageOutBytes).toBe(10);
    c.advance(RATE_SECONDS * 1000);
    expect(stats.rates()).toMatchObject({ inPerSecond: 0, datagramShare: null, averageInBytes: null });
  });

  test("sizes, rates and the graph's scale read as people expect", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.00 MB");
    expect(formatRate(2.25)).toBe("2.3");
    expect(formatRate(42.4)).toBe("42");
    expect([0, 1, 3, 7, 12, 60, 180].map(niceCeiling)).toEqual([1, 1, 5, 10, 20, 100, 200]);
  });
});

describe("round trip pings", () => {
  test("a PONG with a ping's id times it: smoothed, lowest and jitter", () => {
    const c = clock();
    const meter = new PingMeter(c.now);
    expect(meter.readings()).toEqual({ rtt: null, minRtt: null, jitter: null, sent: 0, unanswered: 0 });
    const first = meter.ping();
    c.advance(40);
    expect(meter.answer(first)).toBe(true);
    expect(meter.readings()).toMatchObject({ rtt: 40, minRtt: 40, jitter: 20 });
    const second = meter.ping();
    c.advance(24);
    meter.answer(second);
    const readings = meter.readings();
    expect(readings.rtt).toBeCloseTo(0.875 * 40 + 0.125 * 24, 6);
    expect(readings.minRtt).toBe(24);
    expect(readings.jitter).toBeCloseTo(0.75 * 20 + 0.25 * 16, 6);
  });

  test("other PONGs, repeats and unknown ids are not timed", () => {
    const meter = new PingMeter(clock().now);
    const ping = meter.ping();
    expect(meter.answer(null)).toBe(false);
    expect(meter.answer({ netPing: 999 })).toBe(false);
    expect(meter.answer(ping)).toBe(true);
    expect(meter.answer(ping)).toBe(false);
  });

  test("a ping not answered in time counts as unanswered, and a late answer is not timed", () => {
    const c = clock();
    const meter = new PingMeter(c.now);
    const ping = meter.ping();
    c.advance(PING_TIMEOUT_MS);
    expect(meter.readings()).toMatchObject({ sent: 1, unanswered: 1 });
    expect(meter.answer(ping)).toBe(false);
  });
});

describe("wiring", () => {
  test("every packet sent and received is counted, with how it came", () => {
    const socket = read("socket.ts");
    expect(socket).toContain("netStats.sent(encoded.byteLength);");
    expect(socket).toContain(`netStats.received(frame.byteLength, "stream");`);
    expect(socket).toContain(`netStats.received(bytes.byteLength, "datagram");`);
    expect(socket).toContain(`setPingSender((data) => sendRequest({ type: "PING", data }));`);
    expect(socket).toContain(`    case "PONG":
      pingMeter.answer(data);`);
  });

  test("F3 opens the network overlay, a key of its own that can be rebound, and the browser's find is not opened", () => {
    expect(read("keybinds.ts")).toContain(`{ id: "network", label: "Network Overlay", group: "Game", defaultCode: "F3" },`);
    const input = read("input.ts");
    expect(input).toContain("F3: () => toggleNetworkMenu(),");
    expect(input).not.toContain("'F3',");
    expect(read("events.ts")).toContain(`if (action === "network") e.preventDefault();`);
  });

  test("every reading the network window fills in has its place in the page", () => {
    const html = readFileSync(join(import.meta.dir, "..", "webserver", "public", "game.html"), "utf8");
    const start = html.indexOf(`<div id="network-container"`), network = html.slice(start, html.indexOf("<!--", start));
    expect(network).toContain(`id="onlinecount"`);
    expect(network).toContain(`<canvas id="net-graph"`);
    const filled = [...read("netmenu.ts").matchAll(/\btext\("([a-z-]+)"/g)].map((m) => m[1]);
    expect(filled.length).toBeGreaterThan(10);
    for (const id of filled) expect(network).toContain(`id="${id}"`);
  });

  test("the debug menu and what it did are gone; the map editor's own overlays stay, and go when it closes", () => {
    const html = readFileSync(join(import.meta.dir, "..", "webserver", "public", "game.html"), "utf8");
    for (const gone of ["debug-container", "debug-checkbox", "show-grid", "timelapse", "time-override"]) expect(html).not.toContain(gone);
    // (F2 shows the frames a second, and only that)
    expect(read("input.ts")).toContain("F2: () => toggleFps(),");
    expect(read("renderer.ts")).toContain("countFrame(now);");
    expect(html).toContain(`<div id="fps-counter" class="ui"></div>`);
    const editor = read("tileeditor.ts");
    expect(editor).toContain("editorOverlays.collision = isCollision;");
    expect(editor.match(/clearEditorOverlays\(\);/g)).toHaveLength(3);
  });

});
