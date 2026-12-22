import { describe, expect, test } from "bun:test";
import { CLOCK_SAMPLES, ServerClock } from "../webserver/public/js/core/serverclock.ts";
import { latestAnchor } from "../webserver/public/js/core/npcwalking.ts";

// The server's clock on the client: walking NPCs stand where it says, so a clock behind moves them at once when they stop.

function clockWith(serverAhead: number) {
  const at = { local: 1_000_000 };
  const clock = new ServerClock(() => at.local);
  /** One question answered after `trip` ms, the server reading it `up` ms on. */
  const ask = (trip: number, up = trip / 2) => {
    const q = clock.question(), server = at.local + up + serverAhead;
    at.local += trip;
    return clock.answered(q, server);
  };
  return { at, clock, ask, off: () => clock.now() - (at.local + serverAhead) };
}

describe("ServerClock", () => {
  test("is the local clock until the server says the time", () => {
    const { at, clock } = clockWith(500);
    expect(clock.known).toBe(false);
    expect(clock.now()).toBe(at.local);
  });

  test("a SERVER_TIME read 3 s late sets it 3 s behind, and an answer puts it right", () => {
    const { at, clock, ask, off } = clockWith(0);
    const sent = at.local;
    at.local += 3000;
    clock.told(sent);
    expect(clock.known).toBe(true);
    expect(off()).toBe(-3000);
    ask(20);
    expect(off()).toBe(0);
  });

  test("keeps the quickest of the last answers: a slow one does not move it", () => {
    const { ask, off } = clockWith(250);
    ask(20);
    ask(4000, 0);
    expect(off()).toBe(0);
    // the quick one is forgotten once enough came after it
    for (let i = 0; i < CLOCK_SAMPLES; i++) ask(100, 0);
    expect(Math.abs(off())).toBe(50);
  });

  test("a late SERVER_TIME after an answer does not set it back; one ahead of it (another node's clock) sets it on", () => {
    const { at, clock, ask, off } = clockWith(0);
    ask(20);
    clock.told(at.local - 3000);
    expect(off()).toBe(0);
    clock.told(at.local + 700);
    expect(off()).toBe(700);
  });

  test("takes no other PONG for an answer", () => {
    const { at, clock } = clockWith(0);
    expect(clock.answered({ netPing: 3 }, at.local)).toBe(false);
    expect(clock.answered({ clockPing: at.local }, undefined)).toBe(false);
    expect(clock.answered(null, at.local)).toBe(false);
    expect(clock.known).toBe(false);
  });
});

test("of two anchors of a walking NPC, the later one is where it stands", () => {
  const early = { progress: 10, at: 100 }, late = { progress: 90, at: 700 };
  expect(latestAnchor(early, late)).toBe(late);
  expect(latestAnchor(late, early)).toBe(late);
  expect(latestAnchor(null, early)).toBe(early);
  expect(latestAnchor(early, undefined)).toBe(early);
  expect(latestAnchor(null, undefined)).toBe(null);
});
