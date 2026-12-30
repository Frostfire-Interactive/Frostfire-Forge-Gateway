import { pictureFrom } from "./blobpicture.js";

type Load = (url: string) => Promise<HTMLImageElement | null>;

/** The picture there; null when the server has none (it then answers with its placeholder, marked by this header). */
async function fetched(url: string): Promise<HTMLImageElement | null> {
  const response = await fetch(url);
  if (!response.ok || response.headers.get("X-Asset-Fallback")) return null;
  return pictureFrom(await response.blob());
}

const asked = new Set<string>();

/** Has the icon a spell flies as loaded into `icons`. Asked once for each: a spell that has none is thrown just as often as others,
 *  and every throw would ask again. One that could not be asked for is tried again with the next throw. */
export async function loadProjectileIcon(icons: Map<string, HTMLImageElement>, spell: string, url: string, load: Load = fetched): Promise<void> {
  // (the picture for what has none is not thrown at anyone)
  if (/[?&]name=missing_icon(&|$)/.test(url)) return;
  const ask = `${spell}|${url}`;
  if (icons.has(spell) || asked.has(ask)) return;
  asked.add(ask);
  try {
    const icon = await load(url);
    if (icon) icons.set(spell, icon);
  } catch {
    asked.delete(ask);
  }
}
