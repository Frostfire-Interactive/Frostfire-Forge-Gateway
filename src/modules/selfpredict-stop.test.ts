import { expect, test } from "bun:test";
import { SelfPredictor, turnWeight } from "../webserver/public/js/core/selfpredict";
import { setClientSpeeds } from "../webserver/public/js/core/handoffwalk";
import { setServerTickRate } from "../webserver/public/js/core/movementsmoothing";
const TICK = 1000 / 60;
// A stop after turns: the point the client stops at (sent with the stop) is weighed against where the engine's walk is
// as the stop arrives (selfecho.ts agreedStop, walkAheadOf). The engine as handlers/movement.ts walks a predicting
// player: steps timed from the input's arrival, a turn blended from its arrival, at 60 Hz ticks.
test("a stop after up to four turns is always within the stop agreement of the engine's walk", () => {
  setServerTickRate(60);
  setClientSpeeds({ walkSpeed: 180, mountSpeedMultiplier: 2, ghostSpeedMultiplier: 1.5 });
  const units: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0], upleft: [-1, -1], upright: [1, -1], downleft: [-1, 1], downright: [1, 1] };
  const dirs = Object.keys(units);
  let rnd = 99;
  const random = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const hist: number[] = [];
  for (let trial = 0; trial < 400; trial++) {
    const p = new SelfPredictor();
    p.start(5000, 5000, 0);
    const L = 40;
    const phase = random() * TICK;
    const S = { x: 5000, y: 5000, cx: 0, cy: 0, from: "", to: "", turnAt: -1e9, last: 0 };
    const inputs: Array<[number, string]> = [];
    let t = 10; let last = "";
    const n = 1 + Math.floor(random() * 4);
    for (let i = 0; i < n; i++) { let d = dirs[Math.floor(random() * 8)]!; if (d === last) d = dirs[(dirs.indexOf(d) + 1) % 8]!; last = d; inputs.push([t, d]); t += 30 + random() * 200; }
    const stopAt = t;
    // client frames
    let frame = 0; let ci = 0;
    for (let ft = 0; ft <= stopAt; ft += 1) {
      while (ci < inputs.length && inputs[ci]![0] <= ft) { p.advance(ft - frame, ft, null); frame = ft; p.input(inputs[ci]![1], ft); ci++; }
    }
    p.advance(stopAt - frame, stopAt, null);
    p.input("", stopAt);
    const claim = { x: p.x, y: p.y };
    // server
    let walking = false; let si = 0;
    const A = stopAt + L;
    for (let k = 0; ; k++) {
      const tk = k * TICK + phase;
      // inputs arriving before this tick
      while (si < inputs.length && inputs[si]![0] + L <= tk) {
        const [ts, d] = inputs[si]!; const at = ts + L;
        if (!walking) { walking = true; S.from = S.to = d; S.last = at; }
        else { S.from = S.to; S.to = d; S.turnAt = at; S.cx = S.cy = 0; }
        si++;
      }
      if (tk > A) break;
      if (walking) step(tk);
    }
    function step(now: number) {
      const w = turnWeight(S.last, now, S.turnAt);
      const a = units[S.from]!, b = units[S.to]!;
      const sh = (now - S.last) / TICK;
      const sx = (a[0] + (b[0] - a[0]) * w) * 3 * sh + S.cx, sy = (a[1] + (b[1] - a[1]) * w) * 3 * sh + S.cy;
      const mx = Math.round(sx), my = Math.round(sy);
      S.x += mx; S.y += my; S.cx = sx - mx; S.cy = sy - my; S.last = now;
    }
    // Where the walk is at A: the last step plus the walk since, at this moment's blend.
    const since = Math.min(A - S.last, TICK);
    const w = turnWeight(A - since, A, S.turnAt);
    const a = units[S.from]!, b = units[S.to]!;
    const ex = S.x + S.cx + (a[0] + (b[0] - a[0]) * w) * 180 * since / 1000;
    const ey = S.y + S.cy + (a[1] + (b[1] - a[1]) * w) * 180 * since / 1000;
    hist.push(Math.max(Math.abs(claim.x - ex), Math.abs(claim.y - ey)));
  }
  hist.sort((a, b) => a - b);
  // The stop agreement's default is 6 px: none is refused, and nearly all are within a px or two.
  expect(hist.filter((h) => h > 6)).toEqual([]);
  expect(hist[396]!).toBeLessThan(2);
  setServerTickRate(30);
  setClientSpeeds({ walkSpeed: 180, mountSpeedMultiplier: 1.35, ghostSpeedMultiplier: 1.35 });
});
