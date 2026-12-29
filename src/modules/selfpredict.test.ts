import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { CORRECTION_EASE_MS, ChargeWalk, selfCharging, NO_ANSWER_MS, SelfPredictor, engineSpeed, moveData, selfPrediction, selfStunned, tolerancePx, turnWeight, takesUnnumbered } from "../webserver/public/js/core/selfpredict";
import { chestBlocksStep, chestsOn } from "../webserver/public/js/core/chestblock";
import { setClientSpeeds } from "../webserver/public/js/core/handoffwalk";
import { setServerTickRate } from "../webserver/public/js/core/movementsmoothing";

const TICK = 1000 / 60;

/** A map of one 16 x 16 chunk of 32 px tiles with a wall column at tile x = 10 (x 320 to 352). */
const walled = () => {
  const data = new Array(16 * 16).fill(0);
  for (let ty = 0; ty < 16; ty++) data[ty * 16 + 10] = 1;
  return { tilewidth: 32, tileheight: 32, chunkSize: 16, loadedChunks: new Map([["0-0", { width: 16, layers: [{ name: "Collision", data }] }]]) };
};

// The speeds and tick rate are the page's own: put back as they start for the other test files.
afterAll(() => {
  setServerTickRate(30);
  setClientSpeeds({ walkSpeed: 180, mountSpeedMultiplier: 1.35, ghostSpeedMultiplier: 1.35 });
  selfPrediction.stop();
});

let p: SelfPredictor;
beforeEach(() => {
  setServerTickRate(60);
  setClientSpeeds({ walkSpeed: 180, mountSpeedMultiplier: 2, ghostSpeedMultiplier: 1.5 });
  p = new SelfPredictor();
  p.start(100, 100, 0);
});

describe("the walk is played at once", () => {
  test("a key walks the player from the moment it goes down, with no step ahead (the engine times its steps from it)", () => {
    p.input("right", 0);
    expect(p.x).toBe(100);
    p.advance(TICK, TICK, null);
    expect(p.x).toBeCloseTo(100 + (180 * TICK) / 1000, 5);
    p.advance(1000 - TICK, 1000, null);
    expect(p.x).toBeCloseTo(100 + 180, 5);
    expect(p.y).toBe(100);
  });

  test("a diagonal steps the walk speed on each axis, as the engine does", () => {
    p.input("downright", 0);
    p.advance(500, 500, null);
    expect(p.x - 100).toBeCloseTo(p.y - 100, 5);
    expect(p.x - 100).toBeCloseTo(90, 5);
  });

  test("a turn is blended over 50 ms as the engine blends it", () => {
    p.input("right", 0);
    p.advance(100, 100, null);
    p.input("down", 100);
    p.advance(25, 125, null);
    // Half way through the blend: still going right, and already going down.
    const { x, y } = p;
    p.advance(100, 225, null);
    expect(p.x).toBeGreaterThan(x);
    expect(p.y).toBeGreaterThan(y);
    const after = p.x;
    p.advance(100, 325, null);
    expect(p.x).toBe(after);
  });

  test("letting go stands the player at once", () => {
    p.input("right", 0);
    p.advance(200, 200, null);
    const x = p.x;
    p.input("", 200);
    p.advance(200, 400, null);
    // On the nearest whole px (the point sent with the stop).
    expect(p.x).toBe(Math.round(x));
    expect(p.walking()).toBe("");
  });

  test("mounted or a ghost walks at the engine's whole px step times the multiplier", () => {
    expect(engineSpeed({})).toBe(180);
    expect(engineSpeed({ mounted: true })).toBe(360);
    expect(engineSpeed({ isGhost: true })).toBe(270);
    setClientSpeeds({ walkSpeed: 200 });
    // 200 / 30 = 6.67 px a 30 Hz tick: the engine steps 7, so 210 a second.
    expect(engineSpeed({})).toBe(210);
  });

  test("a wall stops the walk where the engine's box test does", () => {
    p.start(280, 100, 0);
    p.input("right", 0);
    p.advance(2000, 2000, walled());
    // The box is 24 wide: its right edge stops short of x 320.
    expect(p.x).toBeLessThan(320 - 12 + 1);
    expect(p.x).toBeGreaterThan(300);
    expect(p.movedWithin(2000, 100)).toBe(false);
  });

  test("the walk ends on the same px at a wall whatever the frame rate, also along it, so the engine's stop moves nothing", () => {
    for (const from of [100, 101, 102.4, 103]) for (const hz of [30, 60, 75, 144, 240, 500]) for (const direction of ["right", "downright"]) {
      p = new SelfPredictor();
      p.start(from, 100, 0);
      const seq = p.input(direction, 0);
      let now = 0;
      while (now < 1300) { now += 1000 / hz; p.advance(1000 / hz, now, walled()); }
      // The box reaches 12 px to the right: 308 is the last whole px before the wall at 320.
      expect(p.x).toBe(308);
      if (direction !== "right") { expect(p.y).toBeGreaterThan(300); continue; }
      expect(p.answer({ seq, elapsed: 1200, x: 308, y: 100, speed: 180, stopped: true }, now)).toBe("kept");
      expect(p.drawn(now)).toEqual({ x: 308, y: 100 });
    }
  });

  test("a diagonal into a wall slides along it", () => {
    p.start(300, 100, 0);
    p.input("downright", 0);
    p.advance(1000, 1000, walled());
    expect(p.y).toBeGreaterThan(250);
    expect(p.x).toBeLessThan(309);
  });
});

describe("what the engine stops the walk for that the map does not show", () => {
  test("a chest stops the walk at its base, as the engine's box test does", () => {
    // A chest with its foot at (200, 110): its base is x 184 to 216, y 94 to 110; the box is x +-12, y to y + 20.
    p.chests = [{ x: 200, y: 110 }];
    p.input("right", 0);
    p.advance(2000, 2000, null);
    expect(p.x).toBeLessThanOrEqual(172.5);
    expect(p.x).toBeGreaterThan(160);
    expect(p.movedWithin(2000, 100)).toBe(false);
  });

  test("a player a chest dropped on can walk off it", () => {
    p.start(200, 100, 0);
    p.chests = [{ x: 200, y: 110 }];
    p.input("right", 0);
    p.advance(500, 500, null);
    expect(p.x).toBeGreaterThan(280);
  });

  test("the chest test is the engine's", () => {
    const chest = [{ x: 200, y: 110 }];
    expect(chestBlocksStep(chest, { x: 170, y: 100 }, { x: 173, y: 100 })).toBe(true);
    expect(chestBlocksStep(chest, { x: 170, y: 100 }, { x: 172, y: 100 })).toBe(false);
    // Under its base (y at or past its foot) the player walks by.
    expect(chestBlocksStep(chest, { x: 170, y: 110 }, { x: 200, y: 110 })).toBe(false);
  });

  test("the chests on this map are taken, those of another left out", () => {
    const list = [{ x: 1, y: 2, map: "Overworld" }, { x: 3, y: 4, map: "cave.json" }, { x: 5, y: 6 }, { x: "no", y: 1 }];
    expect(chestsOn(list, "overworld.json")).toEqual([{ x: 1, y: 2 }, { x: 5, y: 6 }]);
    expect(chestsOn(null, "overworld")).toEqual([]);
  });

  test("stunned or held, the walk stands, and the first step waits too", () => {
    p.frozen = true;
    p.input("right", 0);
    expect(p.x).toBe(100);
    p.advance(500, 500, null);
    expect(p.x).toBe(100);
    p.frozen = false;
    p.advance(500, 1000, null);
    expect(p.x).toBeCloseTo(190, 5);
  });

  test("a stun is an active stun effect not yet ended", () => {
    expect(selfStunned({ activeEffects: [{ id: "stun:hammer", endTime: 2000 }] }, 1000)).toBe(true);
    expect(selfStunned({ activeEffects: [{ id: "stun:hammer", endTime: 2000 }] }, 2000)).toBe(false);
    expect(selfStunned({ activeEffects: [{ id: "slow:frost", endTime: 2000 }] }, 1000)).toBe(false);
    expect(selfStunned({ activeEffects: [{ id: "modifier:ice", rooted: true, endTime: 2000 }] }, 1000)).toBe(true);
    expect(selfStunned({ activeEffects: [{ id: "modifier:ice", rooted: true, endTime: 2000 }] }, 2000)).toBe(false);
    expect(selfStunned({}, 1000)).toBe(false);
    expect(selfStunned(null, 1000)).toBe(false);
  });
});

describe("the engine's answers check the walk", () => {
  test("an answer within the engine's tick of the walk then is kept as it is", () => {
    const seq = p.input("right", 0);
    p.advance(500, 500, null);
    const x = p.x;
    // The engine had walked 300 ms of it at 154 (a tick behind the smooth walk's 155.5).
    expect(p.answer({ seq, elapsed: 300, x: 100 + 54, y: 100, speed: 180, stopped: false }, 500)).toBe("kept");
    expect(p.x).toBe(x);
    expect(p.corrections).toBe(0);
  });

  test("the network delay cancels out: the answer is set against the walk the same time after the input", () => {
    const seq = p.input("right", 0);
    p.advance(1000, 1000, null);
    // Arrives 400 ms late: still compared with 200 ms into the walk.
    expect(p.answer({ seq, elapsed: 200, x: 100 + 36, y: 100, speed: 180, stopped: false }, 1000)).toBe("kept");
  });

  test("a larger difference is folded into the walk and eased out on screen", () => {
    const seq = p.input("right", 0);
    p.advance(500, 500, null);
    const before = p.x;
    const then = p.at(300)!;
    expect(p.answer({ seq, elapsed: 300, x: then.x - 10, y: 100, speed: 180, stopped: false }, 500)).toBe("corrected");
    expect(p.x).toBeCloseTo(before - 10, 5);
    // Drawn where it was, then easing to the walk.
    expect(p.drawn(500).x).toBeCloseTo(before, 5);
    expect(p.drawn(500 + CORRECTION_EASE_MS).x).toBeCloseTo(before - 10 + 10 / Math.E, 5);
    expect(p.drawn(500 + CORRECTION_EASE_MS * 8).x).toBeCloseTo(before - 10, 1);
    expect(p.corrections).toBe(1);
  });

  test("the walk since a correction is moved with it: the next answer in step is kept", () => {
    const seq = p.input("right", 0);
    p.advance(500, 500, null);
    const then = p.at(300)!;
    p.answer({ seq, elapsed: 300, x: then.x - 10, y: 100, speed: 180, stopped: false }, 500);
    p.advance(100, 600, null);
    const later = p.at(450)!;
    expect(p.answer({ seq, elapsed: 450, x: later.x, y: 100, speed: 180, stopped: false }, 600)).toBe("kept");
    expect(p.corrections).toBe(1);
  });

  test("a jump past the teleport size is taken at once", () => {
    const seq = p.input("right", 0);
    p.advance(500, 500, null);
    expect(p.answer({ seq, elapsed: 300, x: 900, y: 900, speed: 180, stopped: false }, 500)).toBe("snapped");
    expect(p.drawn(500).x).toBeGreaterThan(890);
    expect(p.snaps).toBe(1);
  });

  test("a walk starts and ends when the key goes down and up, not a frame before or after it", () => {
    // 60 frames a second, the key down for 40 ms between them: 40 ms of walking, whatever the frames.
    for (const down of [1, 5, 9, 15]) {
      p = new SelfPredictor();
      p.start(100, 100, 0);
      p.advance(TICK, 0, null);
      p.input("downright", down);
      for (let f = 1; f * TICK < down + 40; f++) p.advance(TICK, f * TICK, null);
      const before = p.at(down)!;
      expect(before).toEqual({ x: 100, y: 100 });
      p.input("", down + 40);
      expect(p.x).toBe(Math.round(100 + 180 * 0.04));
      expect(p.y).toBe(p.x);
      p.advance(TICK, down + 60, null);
      expect(p.x).toBe(Math.round(100 + 180 * 0.04));
    }
  });

  test("the engine's whole px on a diagonal do not move the player to and fro", () => {
    const seq = p.input("downright", 0);
    let most = 0;
    for (let now = 10; now <= 2000; now += 10) {
      p.advance(10, now, null);
      if (now % 100 !== 0) continue;
      const x = p.x;
      // A px or so off on both axes, the other way each time.
      const off = (now / 100) % 2 ? 1.3 : -1.3;
      const real = 100 + 0.18 * now;
      expect(p.answer({ seq, elapsed: now, x: real + off, y: real + off, speed: 180, stopped: false }, now)).toBe("kept");
      most = Math.max(most, Math.abs(p.x - x));
    }
    expect(most).toBeLessThan(0.6);
  });

  test("a small difference is not folded into a wall the player stands at", () => {
    const seq = p.input("downright", 0);
    p.advance(2000, 2000, walled());
    expect(p.x).toBe(308);
    p.answer({ seq, elapsed: 2000, x: 310, y: Math.round(p.y), speed: 180, stopped: false }, 2000);
    expect(p.x).toBe(308);
  });

  test("a stop of the newest input stands the player on the engine's point (a wall it knows of, a stun)", () => {
    const seq = p.input("right", 0);
    p.advance(500, 500, null);
    expect(p.answer({ seq, elapsed: 400, x: 160, y: 100, speed: 180, stopped: true }, 500)).toBe("settled");
    expect(p.x).toBe(160);
    expect(p.walking()).toBe("");
    p.advance(500, 1000, null);
    expect(p.x).toBe(160);
    // The next key walks again.
    p.input("left", 1000);
    expect(p.walking()).toBe("left");
  });

  test("a stop of an older input does not stand a newer walk", () => {
    const first = p.input("right", 0);
    p.advance(100, 100, null);
    p.input("down", 100);
    p.advance(100, 200, null);
    p.answer({ seq: first, elapsed: 100, x: p.at(100)!.x, y: 100, speed: 180, stopped: true }, 200);
    expect(p.walking()).toBe("down");
  });

  test("the engine's speed is walked from its answer on (a slow, an admin's speed)", () => {
    const seq = p.input("right", 0);
    p.answer({ seq, elapsed: 0, x: p.x, y: 100, speed: 90, stopped: false }, 0);
    const x = p.x;
    p.advance(1000, 1000, null);
    expect(p.x - x).toBeCloseTo(90, 5);
  });

  test("the tolerance is a tick and a half of walking and a px", () => {
    expect(tolerancePx(180, TICK)).toBeCloseTo(180 * TICK * 1.5 / 1000 + 1, 5);
  });
});

describe("a stop the engine agrees to", () => {
  test("letting go stands the walk on a whole px, and the engine's answer there moves nothing", () => {
    const walk = p.input("right", 0);
    p.advance(333, 333, null);
    expect(Number.isInteger(p.x)).toBe(false);
    const stop = p.input("", 333);
    expect(Number.isInteger(p.x)).toBe(true);
    const x = p.x;
    expect(p.answer({ seq: stop, elapsed: 2, x, y: 100, speed: 180, stopped: true }, 360)).toBe("kept");
    expect(p.drawn(360).x).toBe(x);
    expect(p.drawn(500).x).toBe(x);
    expect(walk).not.toBe(stop);
  });

  test("an engine that stood elsewhere (a wall it knows of) still moves the player to its point", () => {
    p.input("right", 0);
    p.advance(333, 333, null);
    const stop = p.input("", 333);
    expect(p.answer({ seq: stop, elapsed: 2, x: p.x - 4, y: 100, speed: 180, stopped: true }, 360)).toBe("settled");
  });
});

describe("positions the server sets", () => {
  test("a near one is eased to, a far one taken; a walk going on is numbered again", () => {
    p.input("right", 0);
    p.advance(100, 100, null);
    expect(p.place(p.x + 20, 100, 100)).toBe("settled");
    expect(p.takeResend(100)).toBe(true);
    expect(p.place(5000, 100, 100)).toBe("snapped");
    expect(p.drawn(100).x).toBe(5000);
  });

  test("the point it already has changes nothing", () => {
    p.input("right", 0);
    p.advance(100, 100, null);
    expect(p.place(p.x, p.y, 100)).toBe("kept");
    expect(p.takeResend(100)).toBe(false);
  });

  test("a walk input left unanswered is sent again", () => {
    p.input("right", 0);
    p.advance(NO_ANSWER_MS / 2, NO_ANSWER_MS / 2, null);
    expect(p.takeResend(NO_ANSWER_MS / 2)).toBe(false);
    p.advance(NO_ANSWER_MS, NO_ANSWER_MS * 1.5, null);
    expect(p.takeResend(NO_ANSWER_MS * 1.5)).toBe(true);
    expect(p.takeResend(NO_ANSWER_MS * 1.6)).toBe(false);
  });
});

describe("what is sent", () => {
  test("a numbered input while the walk is played here, the plain direction when it is not", () => {
    selfPrediction.stop();
    expect(moveData("RIGHT", 0)).toBe("RIGHT");
    selfPrediction.start(0, 0, 0);
    const sent = moveData("RIGHT", 0) as { d: string; q: number };
    expect(sent.d).toBe("RIGHT");
    expect(selfPrediction.walking()).toBe("right");
    const stop = moveData("ABORT", 10) as { d: string; q: number; x: number; y: number };
    // The stop says where the walk here stopped, on a whole px.
    expect(stop).toEqual({ d: "ABORT", q: (sent.q + 1) & 0xffff, x: selfPrediction.x, y: selfPrediction.y });
    expect(Number.isInteger(stop.x) && Number.isInteger(stop.y)).toBe(true);
    expect(selfPrediction.walking()).toBe("");
    selfPrediction.stop();
  });
});

describe("many turns", () => {
  /**
   * The engine as handlers/movement.ts walks a predicting player: at its ticks (60 Hz), a step of the walk since the
   * last (timed steps) with a sub-px carry, timed from when the first input arrived, a turn counted from when its input
   * arrived and blended over the ticks that straddle it (selfecho.ts turnWeight), and an answer about every 100 ms.
   * The network delay varies.
   */
  function run(seed: number, turns: number, JITTER = 16) {
    let rnd = seed;
    const random = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const dirs = ["up", "down", "left", "right", "upleft", "upright", "downleft", "downright"];
    const units: Record<string, [number, number]> = {
      up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0], upleft: [-1, -1], upright: [1, -1], downleft: [-1, 1], downright: [1, 1],
    };
    const STEP = 3;
    const server = { x: 5000, y: 5000, cx: 0, cy: 0, from: "", to: "", turnAt: -1e9, lastStep: 0, walking: false, seq: 0, seqAt: 0, echoAt: -1e9 };
    p = new SelfPredictor();
    p.start(5000, 5000, 0);
    type Event = { t: number; order: number; run: () => void };
    const events: Event[] = [];
    let order = 0;
    const at = (t: number, run: () => void) => events.push({ t, order: order++, run });
    const delay = () => 40 + (random() - 0.5) * JITTER;
    // The player turns every 40 to 300 ms.
    let t = 50;
    let last = "";
    for (let i = 0; i < turns; i++) {
      let d = dirs[Math.floor(random() * dirs.length)]!;
      if (d === last) d = dirs[(dirs.indexOf(d) + 1) % dirs.length]!;
      last = d;
      const sendAt = t;
      const dir = d;
      at(sendAt, () => {
        const q = p.input(dir, sendAt);
        at(sendAt + delay(), () => {
          const now = events[0]!.t;
          server.seq = q;
          server.seqAt = now;
          if (!server.walking) {
            // Timed from the input's arrival; the first step is the next tick's.
            server.walking = true;
            server.from = dir;
            server.to = dir;
            server.cx = server.cy = 0;
            server.lastStep = now;
          } else if (server.to !== dir) {
            server.from = server.to;
            server.to = dir;
            // (the part of a px it carries goes on through the turn, for a client that predicts)
            server.turnAt = now;
          }
        });
      });
      t += 40 + random() * 260;
    }
    const end = t + 200;
    function step(now: number) {
      const w = turnWeight(server.lastStep, now, server.turnAt);
      const a = units[server.from]!;
      const b = units[server.to]!;
      const share = (now - server.lastStep) / TICK;
      const sx = (a[0] + (b[0] - a[0]) * w) * STEP * share + server.cx;
      const sy = (a[1] + (b[1] - a[1]) * w) * STEP * share + server.cy;
      const mx = Math.round(sx);
      const my = Math.round(sy);
      server.x += mx;
      server.y += my;
      server.cx = sx - mx;
      server.cy = sy - my;
      server.lastStep = now;
      if (now - server.echoAt >= 100 - TICK / 2) {
        server.echoAt = now;
        const answer = { seq: server.seq, elapsed: now - server.seqAt, x: server.x, y: server.y, speed: 180, stopped: false };
        at(now + delay(), () => p.answer(answer, events[0]!.t));
      }
    }
    for (let k = 1; k * TICK < end; k++) at(k * TICK + 3, () => { if (server.walking) step(events[0]!.t); });
    // The client's frames, on their own phase.
    let frameAt = 0;
    for (let f = 1; f * TICK < end; f++) {
      const ft = f * TICK + 9;
      at(ft, () => { p.advance(ft - frameAt, ft, null); frameAt = ft; });
    }
    while (events.length) {
      events.sort((x, y) => x.t - y.t || x.order - y.order);
      events[0]!.run();
      events.shift();
    }
    return { corrections: p.corrections, snaps: p.snaps };
  }

  test("200 turns need no correction while the delay varies by a few ms", () => {
    for (const seed of [1, 7, 42, 1234]) {
      expect(run(seed, 200, 0)).toEqual({ corrections: 0, snaps: 0 });
      expect(run(seed, 200, 4)).toEqual({ corrections: 0, snaps: 0 });
    }
  });

  test("with a delay varying by 16 ms, a correction is rare and never a jump", () => {
    // Such a turn reached the engine 16 ms nearer the one before than it was pressed: the walk there really differs.
    let corrections = 0;
    for (const seed of [1, 7, 42, 1234]) {
      const result = run(seed, 200, 16);
      expect(result.snaps).toBe(0);
      corrections += result.corrections;
    }
    expect(corrections).toBeLessThanOrEqual(2);
  });

  test("the turn weight: none before the turn, all of it after the blend, and the mean of the blend in between", () => {
    expect(turnWeight(0, 10, 20)).toBe(0);
    expect(turnWeight(100, 120, 20)).toBe(1);
    // Over the whole blend the mean is a half.
    expect(turnWeight(20, 70, 20)).toBeCloseTo(0.5, 10);
    // A step that straddles the turn: 10 ms before it, 10 ms into the blend (a mean of 0.1 there).
    expect(turnWeight(10, 30, 20)).toBeCloseTo((0 * 10 + 0.1 * 10) / 20, 10);
    // Fine steps add up to one coarse step.
    let sum = 0;
    for (let s = 0; s < 100; s++) sum += turnWeight(s, s + 1, 37.5) / 100;
    expect(turnWeight(0, 100, 37.5)).toBeCloseTo(sum, 10);
  });
});

describe("crossing to another node", () => {
  const core = (name: string) => require("node:fs").readFileSync(require("node:path").join(import.meta.dir, "..", "webserver", "public", "js", "core", name), "utf8").replaceAll("\r\n", "\n");

  test("a restart is eased from where the player is drawn, and a jump is not", () => {
    p.start(200, 100, 0, { x: 190, y: 100 });
    expect(p.drawn(0).x).toBeCloseTo(190, 5);
    expect(p.drawn(1000).x).toBeCloseTo(200, 3);
    p.start(200, 100, 0, { x: 200 + 500, y: 100 });
    expect(p.drawn(0).x).toBe(200);
  });

  test("a new node's unnumbered steps are not taken while walking, until it answers a numbered input", () => {
    p.start(100, 100, 0);
    expect(p.numbered).toBe(false);
    p.input("right", 0);
    expect(takesUnnumbered(p, false)).toBe(false);
    // A jump (a teleport) is taken all the same.
    expect(takesUnnumbered(p, true)).toBe(true);
    p.answer({ seq: 1, elapsed: 0, x: Math.round(p.x), y: 100, speed: 180, stopped: false }, 0);
    expect(p.numbered).toBe(true);
    expect(takesUnnumbered(p, false)).toBe(true);
    // Standing, a point the server sets is taken.
    const q = new SelfPredictor();
    q.start(100, 100, 0);
    expect(takesUnnumbered(q, false)).toBe(true);
  });

  test("wiring: the walk is played through a handoff gap, which is still reported, and the held walk is sent as it ends", () => {
    const renderer = core("renderer.ts");
    const step = renderer.slice(renderer.indexOf("function stepSelfPrediction("));
    const body = step.slice(0, step.indexOf("\n}\n"));
    // On through a gap the new node walks as reported: no freeze while the player moves to the other node.
    expect(body).toContain("const on = map !== null && ((getMovementAllowed() && !getHandoffGap()) || gap) && !isSelfDead() && !!currentPlayer?.position;");
    expect(body).toContain("if (held !== selfPrediction.direction) selfPrediction.input(held, now, currentPlayer);");
    expect(body).toContain("if (!gapPredicted) selfPrediction.numbered = false;");
    expect(body).toContain(`sendRequest({ type: "MOVEXY", data: { d: held.toUpperCase(), q, x: Math.round(selfPrediction.x), y: Math.round(selfPrediction.y), h: 1 } });`);
    expect(body).toContain("if (!gap && selfPrediction.takeResend(now)) {");
    expect(renderer).toContain("return getHandoffGap() && getGapReports();");
    // The gap is still reported to the new node; the old gap walk no longer moves or poses the player then.
    expect(renderer).toContain("noteGapFrame(direction, direction ? walkMs : 0, now,");
    expect(renderer).toContain("if (!predictsGap()) advanceSelf(currentPlayer, direction, walkMs, window.mapData);");
    expect(renderer).toContain("if (finished && !predictsGap()) advanceSelf(currentPlayer, finished.walk, finished.ms, window.mapData);");
    const socket = core("socket.ts");
    expect(socket).toContain("if (selfPrediction.active && (!selfPrediction.walking() || Math.hypot(x - selfPrediction.x, y - selfPrediction.y) > TELEPORT_PX)) {");
  });

  test("wiring: a restart with a walk key held walks on and sends it numbered; unnumbered steps go through takesUnnumbered", () => {
    const renderer = core("renderer.ts");
    const restart = renderer.slice(renderer.indexOf("if (!selfPrediction.active) {"));
    const body = restart.slice(0, restart.indexOf("\n  }\n"));
    expect(body).toContain("selfPrediction.start(currentPlayer.position.x, currentPlayer.position.y, now, currentPlayer.renderPosition);");
    expect(body).toContain("walkToResume = true;");
    const resume = renderer.slice(renderer.indexOf("function resumeWalk("));
    expect(resume.slice(0, resume.indexOf("\n}\n"))).toContain(`if (held) sendRequest({ type: "MOVEXY", data: held.toUpperCase() });`);
    // Keys and a stick held through a portal do not walk on: they would walk straight back into it.
    expect(resume).toContain(`gapDirection(keys, heldThroughWarp.stickFree(!!stick) ? stick : "")`);
    const freed = renderer.indexOf("const walkKeys = heldThroughWarp.free(pressedKeys);");
    expect(freed).toBeGreaterThan(renderer.indexOf("  observeTransit(playersArray, transitNow);"));
    expect(renderer.indexOf("  resumeWalk(walkKeys);")).toBeGreaterThan(freed);
    const socket = core("socket.ts");
    expect(socket).toContain("else if (takesUnnumbered(selfPrediction, warpedHere)) selfPrediction.place(sx, sy, now);");
  });
});

describe("someone who cannot stop", () => {
  test("walks the way they look while it lasts, and stops after it with no key held", () => {
    expect(selfCharging({ activeEffects: [{ id: "modifier:rush", charging: true, endTime: 2000 }] }, 1000)).toBe(true);
    expect(selfCharging({ activeEffects: [{ id: "modifier:rush", charging: true, endTime: 2000 }] }, 2000)).toBe(false);
    const walk = new ChargeWalk();
    expect(walk.next(false, "", "left", false, 0)).toBeNull();
    expect(walk.next(true, "", "left", false, 1000)).toBe("left");
    expect(walk.next(true, "", "left", false, 1016)).toBeNull();
    expect(walk.next(true, "left", "left", false, 1300)).toBeNull();
    expect(walk.next(false, "left", "left", false, 5000)).toBe("abort");
    expect(walk.next(false, "left", "left", false, 5016)).toBeNull();
    walk.next(true, "up", "up", true, 6000);
    expect(walk.next(false, "up", "up", true, 7000)).toBeNull();
  });
});
