import { button, card, confirmDialog, count, el, iconButton, openDialog, subcard, tag } from "./toolkit.js";
import { activityDraft, waySentence, type ActivityView } from "./activityrules.js";
import { moveRank, professionPacket, reach, validateProfession, type Rank } from "./professioneditorrules.js";
import { NO_PROFESSION, sectionId, sectionsOf, type Section } from "./professionsections.js";
import { clone, grid, line, pictureChoices, pictureOf, problem, renderGains, renderList, stack, type EditorData, type Page, type Tab } from "./professiontab.js";
import { pickActivity } from "./professiontabactivities.js";

// The Professions part: what a profession is called, the ranks that raise the most skill a player can have in it, the
// skill a success gives, and a tab for each of its activities, with what they go by. The last one listed is no profession:
// it holds what asks for none.

const isNone = (draft: any): boolean => draft.id === NO_PROFESSION;
/** Its tabs. They are of what is saved, also while what is typed here is not. */
const tabsOf = (draft: any, data: EditorData): Section[] => {
  if (isNone(draft)) return sectionsOf(data, null);
  const held = data.professions.find((one) => one.id === draft.id);
  return sectionsOf(data, held ?? { ...draft, id: -1, activities: [] });
};
/** Everything listed under one, for the search: a recipe or a rule set is found by the profession it is in. */
const inside = (sections: Section[]) => sections.flatMap((section) => section.lists.flatMap((list) => list.rows.map((row) => `${row.name} ${row.item ?? ""}`))).join(" ");

export const professionsTab: Tab = {
  kind: "professions",
  idle: "Pick a profession from the list on the left, or make a new one.",
  rows: (data) => [
    ...data.professions.map((profession) => {
      const sections = sectionsOf(data, profession);
      return {
        id: profession.id, name: profession.name, search: `${profession.name} ${inside(sections)}`, image: pictureOf(data.icons, profession.icon),
        note: sections.filter((section) => section.lists.length).map((section) => section.label).join(", ") || "No activity yet", tags: profession.kind === "secondary" ? [tag("Secondary")] : [],
      };
    }),
    { id: NO_PROFESSION, name: "No profession", search: `no profession ${inside(sectionsOf(data, null))}`, note: "What asks for none", fixed: true },
  ],
  draftOf: (id, data) => {
    if (id === NO_PROFESSION) return { id, name: "No profession" };
    const profession = data.professions.find((held) => held.id === id);
    return profession ? clone(profession) : null;
  },
  blank: (data) => ({ id: null, name: "New Profession", icon: null, description: "", kind: "primary", start_skill: 1, ranks: clone(data.defaults.ranks), gains: clone(data.defaults.gains), activities: [], trainers: [], players: 0 }),
  nameOf: (draft) => String(draft.name ?? ""),
  idOf: (draft) => draft.id,
  imageOf: (draft, data) => pictureOf(data.icons, draft.icon),
  validate: (draft, data) => (isNone(draft) ? {} : validateProfession(draft, data)),
  fixed: isNone,
  sections: tabsOf,
  sectionOf: (path) => (/^(ranks|gains)/.test(path) ? "ranks" : "general"),
  afterSections(draft, page) {
    if (typeof draft.id !== "number") return null;
    const held = page.data.professions.find((one) => one.id === draft.id);
    return held ? button("Activity", () => pickActivity(page, held), { icon: "plus", small: true, kind: "quiet", tip: "Give it another thing to do" }) : null;
  },
  save: { packet: "PROFESSION_EDITOR_SAVE_PROFESSION", data: professionPacket },
  remove: {
    packet: "PROFESSION_EDITOR_DELETE_PROFESSION",
    warning: (draft) => ["This cannot be undone.", draft.players > 0 ? `${count(draft.players, "character has it and loses", "characters have it and lose")} the skill and the ranks trained in it.` : "No character has it."],
  },

  render(main, draft, page) {
    const { data } = page;
    const section = tabsOf(draft, data).find((one) => one.id === page.section);
    if (section?.lists.length) return renderActivity(main, section, draft, page);
    if (isNone(draft)) return;
    if (page.section === "ranks") {
      renderRanks(main, draft, page);
      renderGains(card(main, "Skill gain", "What a success teaches, by how far the player's skill is past the one required. A recipe or a rule set can have its own").body, page, draft, "gains");
      return;
    }
    const general = grid(card(main, "Profession", "What players see in their professions window").body);
    general.appendChild(page.field({ key: "name", label: "Name", type: "text", maxLength: 64, hint: "Must be unique." }, "name", draft));
    general.appendChild(page.field({ key: "icon", label: "Icon", type: "asset", assets: pictureChoices(data.icons), fallback: "book", rerender: true }, "icon", draft));
    general.appendChild(page.field({
      key: "kind", label: "Kind", type: "segmented", options: () => [{ value: "primary", label: "Primary" }, { value: "secondary", label: "Secondary" }], rerender: true,
      hint: `A player can have ${data.primaryMax} primary ones (a game setting), and every secondary one.`,
    }, "kind", draft));
    general.appendChild(page.field({ key: "start_skill", label: "Skill it starts with", type: "number", min: 0, step: 1 }, "start_skill", draft));
    general.appendChild(page.field({ key: "description", label: "Description", type: "textarea", maxLength: 500 }, "description", draft));

    if (draft.id === null) return;
    const others = el("div", "tl-rows");
    line(others, "Trainers", draft.trainers.length ? draft.trainers.join(", ") : "No NPC teaches it yet, so nobody can learn it.");
    line(others, "Players", draft.players > 0 ? `${count(draft.players, "character has", "characters have")} it.` : "No character has it yet.");
    card(main, "Who has it", "What an NPC teaches is set in the NPC editor").body.appendChild(others);
  },

  summary(draft, data) {
    if (isNone(draft)) return ["What is listed here asks for no profession: anyone can do it."];
    const ranks: Rank[] = draft.ranks, reaches = reach(ranks);
    const lines = ranks.length ? [`Players learn it as ${ranks[0]!.name || "its first rank"} from a trainer, and can then have up to ${reaches[0]} skill. With every rank they reach ${reaches.at(-1)}.`] : [];
    lines.push(draft.kind === "primary" ? `It takes one of a player's ${data.primaryMax} primary professions.` : "It takes none of a player's primary professions.");
    lines.push(`It starts at ${draft.start_skill || 0} skill.`, "Players are only offered a rank once they have the skill and the level it needs.");
    return lines;
  },
};

function renderRanks(main: HTMLElement, draft: any, page: Page): void {
  const { data } = page;
  const ranks: Rank[] = draft.ranks, reaches = reach(ranks);
  const part = stack(card(main, "Ranks", "Trained in this order, each raising the most skill a player can have").body);
  problem(part, page.error("ranks"));
  const move = (from: number, to: number) => {
    draft.ranks = moveRank(ranks, from, to);
    page.changed("ranks");
  };
  ranks.forEach((rank, index) => {
    const at = `ranks.${index}`;
    const box = subcard({ title: rank.name || `Rank ${index + 1}`, lead: `Up to ${reaches[index]} skill`, wrong: Object.keys(rank).some((key) => page.error(`${at}.${key}`)) });
    box.root.dataset.rank = String(index);
    const up = iconButton("arrowUp", `Move rank ${index + 1} up`, () => move(index, index - 1), { size: 15 });
    const down = iconButton("arrowDown", `Move rank ${index + 1} down`, () => move(index, index + 1), { size: 15 });
    up.disabled = index === 0;
    down.disabled = index === ranks.length - 1;
    up.dataset.keep = `${at}.up`;
    down.dataset.keep = `${at}.down`;
    box.tools.append(up, down, iconButton("trash", `Remove rank ${index + 1}`, () => {
      ranks.splice(index, 1);
      page.changed("ranks");
    }, { danger: true, size: 15 }));
    // What this rank reaches, and every one after it.
    const recount = () => reach(ranks).forEach((sum, i) => {
      const lead = part.querySelector(`[data-rank="${i}"] .tl-subcard-lead`);
      if (lead) lead.textContent = `Up to ${sum} skill`;
    });
    const fields = grid(box.body, 3);
    fields.appendChild(page.field({ key: "name", label: "Name", type: "text", maxLength: 64 }, `${at}.name`, rank, () => { box.title.textContent = rank.name || `Rank ${index + 1}`; }));
    fields.appendChild(page.field({ key: "raise", label: "Raises the most skill by", type: "number", min: 1, step: 1 }, `${at}.raise`, rank, recount));
    if (index > 0) fields.appendChild(page.field({ key: "skill", label: "Skill needed", type: "number", min: 0, step: 1 }, `${at}.skill`, rank));
    fields.appendChild(page.field({ key: "level", label: "Character level needed", type: "number", min: 1, step: 1 }, `${at}.level`, rank));
    fields.appendChild(page.field({ key: "cost", label: "What trainers ask for it", type: "money" }, `${at}.cost`, rank));
    part.appendChild(box.root);
  });
  if (ranks.length < data.limits.ranksMax) {
    part.appendChild(button("Add rank", () => {
      const last = ranks.at(-1), model = last ?? data.defaults.ranks[0];
      // As the one before it, asking for the skill that one reaches.
      ranks.push({ name: "", raise: model?.raise ?? 1, skill: last ? reach(ranks).at(-1)! : 0, level: model?.level ?? 1, cost: model?.cost ?? 0 });
      page.changed();
    }, { icon: "plus", add: true }));
  }
}

/** One of the profession's activities: what it goes by, and how to change it. */
function renderActivity(main: HTMLElement, section: Section, draft: any, page: Page): void {
  const { activity } = section;
  if (activity) {
    const part = card(main, activity.name, waySentence(activityDraft(activity), null, page.data.animations));
    part.body.remove();
    part.tools.appendChild(button("Change how it plays", () => change(activity, draft, page), { small: true }));
    if (typeof draft.id === "number") {
      part.tools.appendChild(button("Remove", async () => {
        const sure = await confirmDialog({ title: `Remove ${activity.name} from ${draft.name}?`, body: "The activity itself stays, for others to use. This is refused while the profession still has something under it.", okLabel: "Remove it" });
        if (sure) page.act("PROFESSION_EDITOR_REMOVE_ACTIVITY", { profession_id: draft.id, activity_id: activity.id }, () => page.redraw(), `${draft.name} no longer has ${activity.name}.`);
      }, { small: true, kind: "quiet-danger" }));
    }
  }
  for (const list of section.lists) renderList(main, list, page);
}

const MOVES: Record<ActivityView["where"], string> = { 
  world: "Its rule sets, areas and objects move", tiles: "Its rule sets move, with the tiles marked for them,", creatures: "Its rule sets move", station: "Its recipes move", anywhere: "Its rule sets move",
};

/** Opens how an activity plays. When others have it too, asks first whether the change is for all of them. */
function change(activity: ActivityView, draft: any, page: Page): void {
  const others = activity.used_by.filter((name) => name !== page.data.professions.find((one) => one.id === draft.id)?.name);
  if (typeof draft.id !== "number" || others.length === 0) return page.open("activities", activity.id);
  const dialog = openDialog(`Change how ${activity.name} plays?`);
  dialog.body.appendChild(el("p", "", `${others.join(", ")} ${others.length === 1 ? "has" : "have"} it too.`));
  const choices = el("div", "tl-rows");
  line(choices, "Change it for everyone", "Every profession that has it plays the new way.", button("Change it", () => {
    dialog.close();
    page.open("activities", activity.id);
  }, { small: true }));
  line(choices, `Make a copy for ${draft.name}`, `${MOVES[activity.where]} to the copy. The others stay as they are.`, button("Make a copy", () => {
    dialog.close();
    page.act("PROFESSION_EDITOR_SPLIT_ACTIVITY", { profession_id: draft.id, activity_id: activity.id }, (id) => {
      // the way back leads to the tab of the copy
      page.open("professions", draft.id, undefined, sectionId(id));
      page.open("activities", id);
    }, `${draft.name} has its own copy now.`);
  }, { small: true }));
  dialog.body.appendChild(choices);
}
