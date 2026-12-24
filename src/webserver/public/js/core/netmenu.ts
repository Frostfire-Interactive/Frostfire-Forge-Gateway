import { formatBytes, formatRate, HISTORY_SECONDS, netStats, niceCeiling, pingMeter, type SecondStat } from "./netstats.js";
import { zoomOf } from "./uiscale.js";

/**
 * The network window (F3): what the connection carries (netstats.ts), round trips timed by a PING a second
 * (PingMeter) and a graph of the packets of the last minute. Refreshed once a second while open, and not at all, nor
 * any ping sent, while shut.
 */

/** The graph's ink on the parchment, as the key's marks over it (game.css .net-in, .net-out). */
const IN_COLOR = "#a35400";
const OUT_COLOR = "#2c5f7c";

type PingSender = (data: { netPing: number }) => void;
let sendPing: PingSender = () => {};
let timer: ReturnType<typeof setInterval> | null = null;

/** How a ping is sent (socket.ts: a PING packet, which the server sends back as a PONG). */
export function setPingSender(sender: PingSender): void {
  sendPing = sender;
}

function container(): HTMLElement | null {
  return document.getElementById("network-container");
}

export function isNetworkMenuOpen(): boolean {
  return container()?.style.display === "block";
}

export function toggleNetworkMenu(): void {
  const menu = container();
  if (!menu) return;
  const show = menu.style.display !== "block";
  menu.style.display = show ? "block" : "none";
  if (timer) clearInterval(timer);
  timer = null;
  if (!show) return;
  refresh();
  timer = setInterval(() => refresh(), 1000);
}

function text(id: string, value: string): void {
  const element = document.getElementById(id);
  if (element && element.textContent !== value) element.textContent = value;
}

function refresh(): void {
  if (!isNetworkMenuOpen()) return;
  const rates = netStats.rates();
  text("net-in-rate", formatRate(rates.inPerSecond));
  text("net-out-rate", formatRate(rates.outPerSecond));
  text("net-in-bytes", formatBytes(rates.inBytesPerSecond));
  text("net-out-bytes", formatBytes(rates.outBytesPerSecond));
  const size = (bytes: number | null) => (bytes === null ? "-" : formatBytes(bytes));
  text("net-in-size", size(rates.averageInBytes));
  text("net-out-size", size(rates.averageOutBytes));
  text("net-datagram-share", rates.datagramShare === null ? "-" : `${Math.round(rates.datagramShare * 100)}%`);
  const totals = netStats.total();
  text("net-in-count", totals.inCount.toLocaleString("en-US"));
  text("net-out-count", totals.outCount.toLocaleString("en-US"));
  text("net-in-total", formatBytes(totals.inBytes));
  text("net-out-total", formatBytes(totals.outBytes));
  drawGraph(netStats.history());
  fillConnection();
  sendPing(pingMeter.ping());
}

/** Round trip, its lowest and its jitter, and the pings no answer came for. */
function fillConnection(): void {
  const readings = pingMeter.readings();
  const ms = (value: number | null) => (value === null ? "-" : `${value.toFixed(1)} ms`);
  text("net-rtt", ms(readings.rtt));
  text("net-min-rtt", ms(readings.minRtt));
  text("net-jitter", ms(readings.jitter));
  text("net-loss", readings.sent > 0 ? `${readings.unanswered} of ${readings.sent}` : "-");
}

/** Packets in and out per second over the last minute, newest on the right, on a scale of 1, 2 or 5 times ten. */
function drawGraph(history: SecondStat[]): void {
  const canvas = document.getElementById("net-graph") as HTMLCanvasElement | null;
  if (!canvas) return;
  const scale = (window.devicePixelRatio || 1) * zoomOf(canvas);
  const width = Math.max(1, Math.round(canvas.clientWidth * scale));
  const height = Math.max(1, Math.round(canvas.clientHeight * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, width, height);

  const top = niceCeiling(Math.max(1, ...history.map((s) => Math.max(s.inCount, s.outCount))));
  text("net-graph-top", String(top));
  const pad = 2 * scale;
  const x = (i: number) => pad + ((width - 2 * pad) * i) / Math.max(1, HISTORY_SECONDS - 1);
  const y = (value: number) => height - pad - ((height - 2 * pad) * value) / top;

  // Quarter lines.
  context.strokeStyle = "rgba(139, 112, 48, 0.35)";
  context.lineWidth = 1 * scale;
  for (let q = 1; q <= 3; q++) {
    const at = Math.round(y((top * q) / 4)) + 0.5;
    context.beginPath();
    context.moveTo(pad, at);
    context.lineTo(width - pad, at);
    context.stroke();
  }

  const line = (pick: (s: SecondStat) => number, color: string, fill: string) => {
    context.beginPath();
    history.forEach((second, i) => (i === 0 ? context.moveTo(x(i), y(pick(second))) : context.lineTo(x(i), y(pick(second)))));
    context.strokeStyle = color;
    context.lineWidth = 2 * scale;
    context.lineJoin = "round";
    context.stroke();
    context.lineTo(x(history.length - 1), y(0));
    context.lineTo(x(0), y(0));
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  };
  line((s) => s.inCount, IN_COLOR, "rgba(163, 84, 0, 0.16)");
  line((s) => s.outCount, OUT_COLOR, "rgba(44, 95, 124, 0.16)");
}
