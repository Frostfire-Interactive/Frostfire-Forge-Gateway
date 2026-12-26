import { beforeEach, expect, test } from "bun:test";
import { CHANGE_WAIT_MS, HotbarSaves, LAYOUT_WAIT_MS, layoutSlots } from "../webserver/public/js/core/hotbarsaves.ts";

let now = 0, saved = 0;
let timers: { at: number; run: () => void }[] = [];
let saves: HotbarSaves;
const pass = (ms: number) => {
  now += ms;
  const due = timers.filter((t) => t.at <= now);
  timers = timers.filter((t) => t.at > now);
  due.forEach((t) => t.run());
};

beforeEach(() => {
  now = 0; saved = 0; timers = [];
  saves = new HotbarSaves(() => { saved++; }, {
    now: () => now,
    after: (ms, run) => { const timer = { at: now + ms, run }; timers.push(timer); return timer; },
    cancel: (timer) => { timers = timers.filter((t) => t !== timer); },
  });
});

test("unlearned spells are saved off the hotbar a little later, once", () => {
  saves.spellsLeft();
  pass(LAYOUT_WAIT_MS / 2);
  saves.spellsLeft();
  expect([saves.held, saved]).toEqual([true, 0]);
  pass(LAYOUT_WAIT_MS);
  expect([saves.held, saved]).toEqual([false, 1]);
  pass(60_000);
  expect(saved).toBe(1);
});

test("the old hotbar is never saved over the one of another subclass", () => {
  saves.spellsLeft();
  saves.layoutArrived();
  expect(saves.held).toBe(false);
  pass(60_000);
  expect(saved).toBe(0);
});

test("the player's own change waits longer for the new hotbar, and only that one change", () => {
  saves.changing(3000);
  pass(3000);
  saves.spellsLeft();
  pass(LAYOUT_WAIT_MS * 3);
  expect([saves.held, saved]).toEqual([true, 0]);
  saves.layoutArrived();
  saves.spellsLeft();
  pass(LAYOUT_WAIT_MS);
  expect(saved).toBe(1);
});

test("a change that was refused does not hold back later saves for long", () => {
  saves.changing(3000);
  pass(3000 + CHANGE_WAIT_MS);
  saves.spellsLeft();
  pass(LAYOUT_WAIT_MS);
  expect(saved).toBe(1);
});

test("a layout fills every slot: names, the old form with a name inside, items, and nothing", () => {
  const known = (spell: string) => spell !== "gone";
  expect(layoutSlots({ 0: "bolt", 1: { name: "ward" }, 2: "item:potion", 3: "gone", 4: null }, 6, known)).toEqual(["bolt", "ward", "item:potion", null, null, null]);
  expect(layoutSlots({ 0: "gone" }, 1)).toEqual(["gone"]);
  expect(layoutSlots(null, 2)).toEqual([null, null]);
});
