import { card, count, el } from "./toolkit.js";
import { stationKindPacket, validateStationKind } from "./professioneditorrules.js";
import { clone, grid, pictureChoices, pictureOf, type EditorData, type Tab } from "./professiontab.js";
import { recipesAt } from "./professiontabrecipes.js";

// The Stations part: the kinds of crafting station there are, each with the sprite it is drawn with and its size.

/** What a station looks like: its sprite, or with none the icon named after its id. */
export const stationImage = (data: EditorData, kind: { id: string | null; sprite: string | null }): string | null =>
  pictureOf(data.sprites, kind.sprite) ?? pictureOf(data.icons, kind.id);

export const stationsTab: Tab = {
  kind: "stations",
  newField: "label",
  idle: "Pick a station from the list on the left, or make a new one. Placement puts them on the map.",
  rows: (data) => data.stationKinds.map((kind) => ({
    id: kind.id, name: kind.label, search: kind.label, image: stationImage(data, kind),
    note: `${recipesAt(data, kind.id)} · ${kind.maps.length ? `on ${count(kind.maps.length, "map")}` : "not placed"}`,
  })),
  draftOf: (id, data) => {
    const kind = data.stationKinds.find((held) => held.id === id);
    return kind ? clone(kind) : null;
  },
  blank: () => ({ id: null, label: "New Station", sprite: null, size: 32, maps: [] }),
  nameOf: (draft) => String(draft.label ?? ""),
  idOf: (draft) => draft.id,
  imageOf: (draft, data) => stationImage(data, draft),
  validate: validateStationKind,
  save: { packet: "PROFESSION_EDITOR_SAVE_STATION_KIND", data: stationKindPacket },
  remove: { packet: "PROFESSION_EDITOR_DELETE_STATION_KIND", warning: () => ["This cannot be undone.", "One that a recipe or a map still has is not deleted: you are told which."] },

  render(main, draft, page) {
    const { data } = page;
    const fields = grid(card(main, "Station", "What players walk up to and craft at").body);
    fields.appendChild(page.field({ key: "label", label: "Name", type: "text", maxLength: 64, hint: "Must be unique." }, "label", draft));
    fields.appendChild(page.field({
      key: "sprite", label: "Sprite", type: "asset", assets: pictureChoices(data.sprites), fallback: "box", rerender: true,
      hint: "From the asset server's sprites. None: the icon named after the station, if there is one.",
    }, "sprite", draft));
    fields.appendChild(page.field({
      key: "size", label: "Height in the game", type: "number", min: data.limits.stationSizeMin, max: data.limits.stationSizeMax, step: 1, unit: "px", hint: "Its width follows the picture.",
    }, "size", draft, () => {
      const picture = document.querySelector<HTMLImageElement>("[data-station-preview]");
      if (picture) picture.style.height = `${Number(draft.size) || 0}px`;
    }));
  },

  aside(aside, draft, page) {
    const { body } = card(aside, "Preview", "At the size it has in the game");
    const image = stationImage(page.data, draft);
    if (!image) return void body.appendChild(el("p", "tl-why", "No picture yet. Pick a sprite."));
    const picture = el("img");
    picture.alt = "";
    picture.dataset.stationPreview = "";
    picture.src = image;
    picture.style.cssText = `display: block; width: auto; max-width: 100%; margin: 0 auto; object-fit: contain; image-rendering: pixelated; height: ${Number(draft.size) || 0}px;`;
    body.appendChild(picture);
  },

  summary(draft, data) {
    if (draft.id === null) return ["Save it, then place it on a map with Placement and pick it as where a recipe is made."];
    return [
      `${recipesAt(data, draft.id)} made at it.`,
      draft.maps.length ? `It stands on ${draft.maps.join(", ")}. Players there see a change at once.` : "It stands on no map yet. Place it with Placement.",
    ];
  },
};
