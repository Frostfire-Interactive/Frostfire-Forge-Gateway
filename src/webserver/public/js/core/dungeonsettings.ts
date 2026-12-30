/** The difficulty of dungeons and of raids and the raid size, which a player or the leader of their party sets in the menu of their own portrait. */

interface ModeOption { mode: string; label: string }
export interface DungeonSettings { dungeon: string; raid: string; size: number | null; options: { dungeon: ModeOption[]; raid: ModeOption[]; sizes: number[] }; mayChange: boolean }

/** A line of the menu: what is set, and what there is to choose from. */
export interface SettingLine { key: string; label: string; disabled: boolean; choices: Array<{ label: string; checked: boolean; run: () => void }> }

let held: DungeonSettings | null = null, changed: (() => void) | null = null;
/** Called whenever what is set has changed; the last one to ask is told. */
export const onDungeonSettingsChange = (told: () => void): void => { changed = told; };

/** DUNGEON_SETTINGS: what is set, and what there is to choose from. */
export function onDungeonSettings(data: DungeonSettings | null): void {
  held = data;
  changed?.();
}

/** The lines of the menu; whoever does not lead the party only sees what is set. What has one choice is left out. */
export function dungeonSettingLines(settings: DungeonSettings | null, set: (change: Record<string, unknown>) => void): SettingLine[] {
  if (!settings) return [];
  const { options, mayChange } = settings;
  const players = (size: number) => `${size} players`;
  const line = (title: string, key: string, now: unknown, choices: Array<{ value: unknown; label: string }>): SettingLine[] => {
    if (choices.length < 2) return [];
    return [{
      key, label: `${title}: ${choices.find(({ value }) => value === now)?.label ?? ""}`, disabled: !mayChange,
      choices: choices.map(({ value, label }) => ({ label, checked: value === now, run: () => { if (value !== now) set({ [key]: value }); } })),
    }];
  };
  const modes = (all: ModeOption[]) => all.map(({ mode, label }) => ({ value: mode, label }));
  return [
    ...line("Dungeon Difficulty", "dungeon", settings.dungeon, modes(options.dungeon)),
    ...line("Raid Difficulty", "raid", settings.raid, modes(options.raid)),
    ...line("Raid Size", "size", settings.size, options.sizes.map((size) => ({ value: size, label: players(size) }))),
  ];
}
export const heldDungeonSettings = (): DungeonSettings | null => held;
