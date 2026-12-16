// Which animation a layer of a character shows when its sheet lacks the one asked for. A player can work with any
// animation of the character's own sheet, and what they wear may have no frames for it.

const has = (animations: Record<string, any>, name: string): boolean => {
  if (animations[name]) return true;
  const split = name.lastIndexOf("_");
  return split > 0 && !!animations[name.slice(0, split)]?.directions?.[name.slice(split + 1)];
};

/**
 * The name when the sheet has it. One it lacks becomes casting, else standing or walking, in the same direction. Null
 * when it has none of them, and for a plain pose it lacks (standing, walking, riding): the layer then stays as it is.
 */
export function poseFor(animations: Record<string, any>, name: string): string | null {
  if (has(animations, name)) return name;
  if (/^(mount_)?(idle|walk)(_|$)/.test(name)) return null;
  const pose = /_walk(_|$)/.test(name) ? "walk" : "idle", direction = name.slice(name.lastIndexOf("_"));
  return [`cast_${pose}${direction}`, `${pose}${direction}`].find((other) => has(animations, other)) ?? null;
}
