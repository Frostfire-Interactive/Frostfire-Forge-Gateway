import { card, count, el, empty, iconButton, tag } from "./toolkit.js";
import { stationBesideAdmin, stationsPacket, validateStations, type StationSpot } from "./professioneditorrules.js";
import { clone, grid, lower, problem, type EditorData, type Tab } from "./professiontab.js";

// The Placement part: the stations that stand on the map the admin is on. They are put where the admin stands, so New
// asks the game where that is (professioneditor.ts).

const label = (data: EditorData, station: string) => data.stationKinds.find((kind) => kind.id === station)?.label ?? station;

export const placementTab: Tab = {
  kind: "placement",
  idle: "Open the map you are on from the list on the left.",
  rows: (data) => [{
    id: data.here, name: data.here || "This map", search: data.here, note: data.stations.length === 0 ? "No station" : count(data.stations.length, "station"), tags: [tag("You are here", "you", "pin")],
  }],
  draftOf: (id, data) => (id === data.here ? { map: data.here, stations: clone(data.stations) } : null),
  blank: (data) => ({ map: data.here, stations: clone(data.stations) }),
  nameOf: (draft) => `the stations of ${draft.map}`,
  idOf: (draft) => draft.map,
  validate: validateStations,
  save: { packet: "PROFESSION_EDITOR_SAVE_STATIONS", data: (draft) => stationsPacket(draft.map, draft.stations) },

  // Where the admin stands: a station added there, or the picked one brought there.
  message(msg, draft, page) {
    const { purpose } = msg, index = Number(msg.index), at = { x: Number(msg.x), y: Number(msg.y) }, feet = Number(msg.feet) || 0;
    if (msg.type !== "standing" || !draft || lower(draft.map) !== lower(msg.map)) return;
    const first = page.data.stationKinds[0];
    if (purpose === "bring" && draft.stations[index]) {
      draft.stations[index] = stationBesideAdmin(at, feet, draft.stations[index].station);
      page.picked = index;
    } else if (purpose === "add" && first) {
      draft.stations.push(stationBesideAdmin(at, feet, first.id));
      page.picked = draft.stations.length - 1;
    } else return;
    page.changed();
  },

  render(main, draft, page) {
    const { data } = page;
    const stations: StationSpot[] = draft.stations;
    main.appendChild(el("p", "tl-why", data.stationKinds.length ? "New puts a station beside you in the game. Pick what kind it is below." : "There is no kind of station yet. Make one in Stations first."));
    if (stations.length === 0) {
      const none = el("section", "tl-card");
      empty(none, "pin", "No station", "Saved like this, the map has none.");
      main.appendChild(none);
    }
    // The last one placed first.
    for (let index = stations.length - 1; index >= 0; index--) {
      const spot = stations[index]!;
      const at = `stations.${index}`;
      const part = card(main, `${label(data, spot.station)} ${index + 1}`, "Where it stands, in px from the map's top left");
      part.root.dataset.station = String(index);
      if (index === page.picked) part.tools.append(tag("Picked", "you"));
      part.tools.append(
        iconButton("pin", `Bring station ${index + 1} to me`, () => page.send({ type: "whereAmI", purpose: "bring", index }), { size: 15 }),
        iconButton("trash", `Remove station ${index + 1}`, () => {
          stations.splice(index, 1);
          if (page.picked === index) page.picked = null;
          else if (page.picked !== null && page.picked > index) page.picked--;
          page.changed("stations");
        }, { danger: true, size: 15 }),
      );
      problem(part.body, page.error(at));
      const fields = grid(part.body, 3);
      fields.appendChild(page.field({ key: "station", label: "Kind", type: "select", asText: true, options: () => data.stationKinds.map((kind) => ({ value: kind.id, label: kind.label })), rerender: true }, `${at}.station`, spot));
      for (const axis of ["x", "y"] as const) fields.appendChild(page.field({ key: axis, label: axis.toUpperCase(), type: "number", min: 0, max: data.limits.coordinateMax, step: 1, unit: "px" }, `${at}.${axis}`, spot));
    }
  },

  summary: (draft) => [
    draft.stations.length === 0 ? `Saved like this, ${draft.map} has no crafting station.` : `${draft.map} has ${count(draft.stations.length, "station")}. How near a player must stand to use one is a game setting.`,
    "They are drawn in the game as they are here, in a frame. Bring to me moves one beside you.",
  ],
};
