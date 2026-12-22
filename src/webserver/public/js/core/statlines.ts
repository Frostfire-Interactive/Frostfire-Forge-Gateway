// The character sheet's stats (game.html #stats-screen-player-info, css/game.css): each line its name and its value,
// laid out by the sheet's styles (the level as a heading, the others as lines with a dotted leader to the value).

/** Writes one stat line: `name` and `value`. */
export function statLine(label: HTMLElement | null | undefined, name: string, value: string | number): void {
  if (!label) return;
  const nameText = document.createElement("span");
  nameText.className = "stat-name";
  nameText.textContent = name;
  const valueText = document.createElement("span");
  valueText.className = "stat-value";
  valueText.textContent = String(value);
  label.replaceChildren(nameText, valueText);
}
