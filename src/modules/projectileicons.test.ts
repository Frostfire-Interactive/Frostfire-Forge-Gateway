import { expect, test } from "bun:test";
import { loadProjectileIcon } from "../webserver/public/js/core/projectileicons.ts";

test("a spell's icon is asked for once, also when there is none, and again when it could not be asked for", async () => {
  const icons = new Map<string, any>(), asked: string[] = [];
  const answers: Record<string, () => any> = { "/bolt": () => ({ width: 32 }), "/none": () => null, "/lost": () => { throw new Error("no connection"); } };
  const load = async (url: string) => { asked.push(url); return answers[url]!(); };
  for (let i = 0; i < 5; i++) await Promise.all(["bolt", "none"].map((spell) => loadProjectileIcon(icons, spell, `/${spell}`, load)));
  expect(asked).toEqual(["/bolt", "/none"]);
  expect([...icons.keys()]).toEqual(["bolt"]);
  await loadProjectileIcon(icons, "lost", "/lost", load);
  answers["/lost"] = () => ({ width: 32 });
  await loadProjectileIcon(icons, "lost", "/lost", load);
  expect([...icons.keys()]).toEqual(["bolt", "lost"]);
});
