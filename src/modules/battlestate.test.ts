import { beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { againstUs, battle, battleMates, battlePins, flagAt, flagOpen, setBattle, setMates, sideColor, sideOf, timeLeft, withUs, type BattlePlace } from "../webserver/public/js/core/battlestate";
import { spotLines, spotsOf } from "../webserver/public/js/core/dungeontoolparts";
import { calling, feats, hudNote, objectiveText, sortedBy, sortedScore, type ScoreRow } from "../webserver/public/js/core/battlescore";

const source = (file: string) => readFileSync(new URL(`../webserver/public/js/core/${file}`, import.meta.url), "utf8").replace(/\r/g, "");

const place = (more: Partial<BattlePlace>): BattlePlace => ({ id: "gy", name: "Graveyard", kind: "graveyard", x: 100, y: 100, owner: null, contestedBy: null, leftMs: 0, destroyed: false, particle: null, ...more });
const start = (places: BattlePlace[], phase = "fighting") => setBattle({ id: "a", name: "The Pass", map: "pass", phase, side: 0, leftMs: 60_000, riseMs: null, sides: [{ name: "Blue", color: "#0000ff", left: 500, players: 2 }, { name: "Red", color: "#ff0000", left: 500, players: 2 }], places, gates: [], reach: 48 }, 1000);
beforeEach(() => setBattle(null));

test("players are on the side the engine says, and on none before it is known or outside a battle", () => {
  expect(sideOf("ann")).toBeNull();
  start([]);
  expect(sideOf("ann")).toBeNull();
  setMates([{ n: "Ann", x: 1, y: 2, d: 0 }]);
  expect([sideOf("ANN"), sideOf("bob")]).toEqual([0, 1]);
  expect([withUs(0), withUs(1), withUs(undefined)]).toEqual([true, false, null]);
  setBattle(null);
  expect([...battleMates()]).toEqual([]);
  expect(battle()).toBeNull();
});

test("whoever only watches sees both sides, is with neither and can use no flag", () => {
  start([place({})]);
  setMates([{ n: "Ann", x: 1, y: 2, d: 0 }]);
  expect([againstUs("ann"), againstUs("bob"), [...battleMates()][0]!.side]).toEqual([false, true, 0]);
  setBattle({ ...battle()!, spectating: true });
  setMates([{ n: "Ann", x: 1, y: 2, d: 0, s: 0 }, { n: "Bob", x: 1, y: 2, d: 0, s: 1 }]);
  expect([sideOf("ann"), sideOf("bob"), sideOf("me")]).toEqual([0, 1, null]);
  expect([againstUs("ann"), againstUs("bob"), withUs(0), withUs(1)]).toEqual([false, false, false, false]);
  expect(flagAt(100, 100)).toBeNull();
});

test("a flag can be used when it is not ours, or when the enemy is taking it", () => {
  expect(flagOpen(place({}), 0)).toBe(true);
  expect(flagOpen(place({ owner: 0 }), 0)).toBe(false);
  expect(flagOpen(place({ owner: 1 }), 0)).toBe(true);
  expect(flagOpen(place({ owner: 0, contestedBy: 1 }), 0)).toBe(true);
  expect(flagOpen(place({ owner: 1, contestedBy: 0 }), 0)).toBe(false);
  expect(flagOpen(place({ kind: "tower", owner: 1, destroyed: true }), 0)).toBe(false);
  expect(flagOpen(place({ kind: "captain", owner: 1 }), 0)).toBe(false);
});

test("the nearest open flag within reach is the one used, and none before the gates open", () => {
  const places = [place({ id: "far", x: 140 }), place({ id: "near", x: 110 }), place({ id: "ours", x: 100, owner: 0 })];
  start(places);
  expect(flagAt(100, 100)?.id).toBe("near");
  expect(flagAt(400, 400)).toBeNull();
  start(places, "preparing");
  expect(flagAt(100, 100)).toBeNull();
});

test("the maps show who has a place, and blink one that is fought over with its time", () => {
  start([place({ owner: 1, contestedBy: 0, leftMs: 5000 }), place({ id: "camp", kind: "camp", owner: 0 })]);
  const [pin, ...rest] = battlePins(2000);
  expect(rest).toEqual([]);
  expect([pin!.color, pin!.leftMs]).toEqual(["#0000ff", 4000]);
  expect(battlePins(2500)[0]!.color).toBe("#ff0000");
  expect(sideColor(1)).toBe("#ff0000");
  expect(timeLeft(500, 9000)).toBe(0);
});

test("the line under the score says what comes next", () => {
  expect(hudNote("preparing", null, false)).toContain("begins");
  expect(hudNote("fighting", 4200, false)).toBe("");
  expect(hudNote("fighting", 4200, true)).toBe("Respawning in 5");
  expect(hudNote("fighting", 0, true)).toBe("");
});

const row = (name: string, side: 0 | 1, more: Partial<ScoreRow> = {}): ScoreRow => ({ name, side, className: "Mage", spec: "Fire", kills: 0, deaths: 0, assists: 0, damage: 0, healing: 0, flags: 0, here: true, ...more });
const rows = [row("a", 0, { kills: 1, damage: 5 }), row("b", 1, { kills: 3, damage: 1, className: "Priest", spec: "Holy" }), row("c", 0, { kills: 1, damage: 9, spec: "Frost" })];
const names = (list: ScoreRow[]) => list.map((one) => one.name).join("");

test("the score is sorted by any column: numbers from the most, names and classes from A, and turned by a second press", () => {
  const kills = { by: "kills", turned: false } as const;
  expect([names(sortedScore(rows, null, kills)), names(sortedScore(rows, 0, kills))]).toEqual(["bca", "ca"]);
  const damage = sortedBy(kills, "damage"), turned = sortedBy(damage, "damage");
  expect([damage, turned, sortedBy(turned, "damage")]).toEqual([{ by: "damage", turned: false }, { by: "damage", turned: true }, { by: "damage", turned: false }]);
  expect([names(sortedScore(rows, null, damage)), names(sortedScore(rows, null, turned))]).toEqual(["cab", "bac"]);
  expect([names(sortedScore(rows, null, sortedBy(kills, "name"))), names(sortedScore(rows, null, sortedBy(kills, "className")))]).toEqual(["abc", "acb"]);
});

test("the best of a battle leaves out what nobody did, and says who by their specialization", () => {
  expect(feats(rows).map(({ label, row: who, value }) => [label, who.name, value])).toEqual([["Most kills", "b", 3], ["Most damage", "c", 9]]);
  expect([calling(rows[0]!), calling({ className: "Mage", spec: "" })]).toEqual(["Fire Mage", "Mage"]);
});

test("the editor reads spots from lines and leaves out what is none", () => {
  const spots = [{ x: 1, y: 2 }, { x: -3, y: 40 }];
  expect(spotsOf(spotLines(spots))).toEqual(spots);
  expect(spotsOf("5 6\nnothing\n7,8; 9, 10")).toEqual([{ x: 5, y: 6 }, { x: 7, y: 8 }, { x: 9, y: 10 }]);
});

test("an answer that changes nothing is not asked about again", () => {
  const code = source("battleground.ts");
  expect(code).toContain("if (standing(status) !== before && isBattleWindowOpen() && !battle())");
  expect(code).toMatch(/function render\(\): void \{\n  if \(!mayDraw\(\)\) return;/);
});

test("an objective is told with what it is worth, and without it when it is worth nothing", () => {
  expect(objectiveText({ kind: "commander", count: 2, worth: 0, every: 0 })).toEqual(["Commander", "Slay the enemy's commander to win the battle."]);
  expect(objectiveText({ kind: "tower", count: 8, worth: 60, every: 0 })).toEqual(["8 towers", "Destroy an enemy tower: they lose 60 reinforcements."]);
  expect(objectiveText({ kind: "captain", count: 2, worth: 0, every: 0 })).toEqual(["Captain", "Slay the enemy's captain."]);
  expect(objectiveText({ kind: "supply", count: 1, worth: 1, every: 45 })).toEqual(["1 supply point", "Holding one gives 1 reinforcement every 45 seconds."]);
});

test("the window is never told what a victory can give, nor which side a player will fight for", () => {
  const book = source("battleground.ts") + source("battlepages.ts");
  expect(book).not.toMatch(/winCoins|winGearPercent|winConsumablePercent|battle-ware/);
  expect(book).not.toContain("invite.side");
});
