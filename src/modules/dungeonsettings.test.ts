import { expect, test } from "bun:test";
import { dungeonSettingLines, onDungeonSettings, onDungeonSettingsChange } from "../webserver/public/js/core/dungeonsettings";

const modes = (...names: string[]) => names.map((name) => ({ mode: name.toLowerCase(), label: name }));
const settings = (over: object = {}): any => ({ dungeon: "normal", raid: "mythic", size: 20, options: { dungeon: modes("Normal", "Heroic"), raid: modes("Normal", "Heroic", "Mythic"), sizes: [10, 20] }, mayChange: true, ...over });

test("each setting has a line with what is set, and its choices with that one marked", () => {
  const sent: unknown[] = [];
  const lines = dungeonSettingLines(settings(), (change) => sent.push(change));
  expect(lines.map(({ label, disabled }) => [label, disabled])).toEqual([["Dungeon Difficulty: Normal", false], ["Raid Difficulty: Mythic", false], ["Raid Size: 20 players", false]]);
  const { choices } = lines[2]!;
  expect(choices.map(({ label, checked }) => [label, checked])).toEqual([["10 players", false], ["20 players", true]]);
  choices[1]!.run();
  expect(sent).toEqual([]);
  choices[0]!.run();
  expect(sent).toEqual([{ size: 10 }]);
});

test("whoever does not lead the party sees what is set and cannot change it", () => {
  expect(dungeonSettingLines(settings({ mayChange: false }), () => {}).every(({ disabled }) => disabled)).toBe(true);
});

test("what has one choice is left out, and nothing is shown before it is known", () => {
  const one = settings({ options: { dungeon: modes("Normal"), raid: [], sizes: [10] } });
  expect(dungeonSettingLines(one, () => {})).toEqual([]);
  expect(dungeonSettingLines(null, () => {})).toEqual([]);
});

test("an open menu is told when what is set changes", () => {
  let told = 0;
  onDungeonSettingsChange(() => told++);
  onDungeonSettings(settings());
  expect(told).toBe(1);
});
