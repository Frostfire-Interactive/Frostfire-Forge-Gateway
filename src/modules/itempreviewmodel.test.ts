import { describe, expect, test } from "bun:test";
import {
  ALL_DIRECTIONS, animationsOf, artNote, cellsFor, directionWords, directionsOf, extentOf, frameWords, layerOf, mountsOf, nextFrameAt, ownSheet, pictureProblem,
  OWN_MOUNT, sheetNameOf, sheetNames, sheetUrl, slotOfFile, stepBack, wearable, wornSlots, type PreviewCell,
} from "../webserver/public/js/core/itempreviewmodel.ts";
import { groupItems, itemIcon } from "../webserver/public/js/core/itemlist.ts";
import { drawLayers } from "../webserver/public/js/core/layercanvas.ts";
import { updateLayeredAnimation } from "../webserver/public/js/core/layeredAnimation.ts";

const facing = (...names: string[]) => ({ directions: Object.fromEntries(names.map((name) => [name, { frames: [0], frameDuration: 100, loop: true }])) });
const body = { animations: { idle: facing("down", "downleft"), mount_walk: facing("down"), cast_idle: facing("down"), mine: facing("down"), wave: { frames: [3] } } };

describe("the animations of the character's sheet", () => {
  test("are all listed, in the sheet's order", () => {
    expect(animationsOf(body).map((a) => a.name)).toEqual(["idle", "mount_walk", "cast_idle", "mine", "wave"]);
    expect(animationsOf(null)).toEqual([]);
  });

  test("a riding one is walking with a mount", () => {
    expect(animationsOf(body).filter((a) => a.mounted).map((a) => a.play)).toEqual(["walk"]);
    expect(animationsOf(body)[2]).toMatchObject({ play: "cast_idle", mounted: false });
  });

  test("a cell each in the direction picked", () => {
    const cells = cellsFor(animationsOf(body), "down");
    expect(cells.map((c) => c.label)).toEqual(["Idle", "Mount walk", "Cast idle", "Mine", "Wave"]);
    expect(new Set(cells.map((c) => c.id)).size).toBe(5);
  });

  test("or one for each direction an animation has", () => {
    expect(directionsOf(animationsOf(body))).toEqual(["down", "downleft"]);
    expect(cellsFor(animationsOf(body), ALL_DIRECTIONS).map((c) => c.label)).toEqual(["Idle, down", "Idle, down left", "Mount walk, down", "Cast idle, down", "Mine, down", "Wave"]);
  });

  test("a direction is written in words", () => {
    expect(["up", "upright", "downleft", "left"].map(directionWords)).toEqual(["Up", "Up right", "Down left", "Left"]);
  });
});

describe("what can be worn", () => {
  const data = { slots: ["helmet", "gloves", "ring", "weapon", "shield"], drawnSlots: { shield: "off_hand_weapon", gloves: "hands", helmet: "helmet", weapon: "weapon", tail: "tail" } };

  test("the drawn slots in the server's order, with the field each sheet goes in; one the client has no layer for is left out", () => {
    expect(wornSlots(data)).toEqual([
      { slot: "helmet", sheetSlot: "helmet", field: "armorHelmetSprite" }, { slot: "gloves", sheetSlot: "hands", field: "armorHandsSprite" },
      { slot: "weapon", sheetSlot: "weapon", field: "armorWeaponSprite" }, { slot: "shield", sheetSlot: "off_hand_weapon", field: "armorOffHandWeaponSprite" },
    ]);
    expect(wornSlots({})).toEqual([]);
  });

  test("the items of those slots, under them as in the item editor", () => {
    const items = [
      { name: "Late", type: "equipment", equipment_slot: "gloves", level_requirement: 9 }, { name: "Ring", type: "equipment", equipment_slot: "ring" },
      { name: "Early", type: "equipment", equipment_slot: "gloves", level_requirement: 1 }, { name: "Cap", type: "equipment", equipment_slot: "helmet" }, { name: "Ore", type: "material" },
    ];
    const [group, ...rest] = groupItems(wearable(items, wornSlots(data)), { types: ["equipment"], slots: data.slots });
    expect(rest).toEqual([]);
    expect(group!.kinds.map((kind) => [kind.name, kind.entries.map((item) => item.name)])).toEqual([["Helmet", ["Cap"]], ["Gloves", ["Early", "Late"]]]);
  });

  test("an item's sheet is its own, or the one named after it", () => {
    expect(sheetNameOf({ name: "Red Cap", sprite_sheet: "Cap_2" })).toBe("Cap_2");
    expect(sheetNameOf({ name: "Red Cap", sprite_sheet: null })).toBe("red cap");
    expect(sheetUrl("https://assets", "red cap")).toEqual({
      name: "red cap", templateUrl: "https://assets/sprite-sheet-template?name=red%20cap", imageUrl: "https://assets/sprite-sheet-image?name=red%20cap",
    });
  });

  test("the mounts and sheets there are", () => {
    const sheets = { mount: [{ name: "mount_red_fox" }], hands: [{ name: "mitts" }] };
    expect(mountsOf(sheets)).toEqual([{ sheet: "mount_red_fox", label: "Red fox" }]);
    expect(mountsOf(undefined)).toEqual([]);
    expect(sheetNames(sheets)).toEqual(new Set(["mount_red_fox", "mitts"]));
  });

  test("an icon by its name, listed or asked of the asset server", () => {
    const icons = { icons: [{ name: "Cap", image: "/cap.png" }], assetServerUrl: "https://assets" };
    expect(itemIcon("cap.png", icons)).toBe("/cap.png");
    expect(itemIcon("red cap", icons)).toBe("https://assets/icon?name=red%20cap");
    expect(itemIcon("", icons)).toBeNull();
  });

  test("the off hand is found on the weapon's layer, alone or beside a weapon", () => {
    const offHand = { id: "shield" }, both = { armor_weapon: { id: "sword", offHand }, armor_hands: null }, alone = { armor_weapon: { id: "shield", offHandOnly: true } };
    expect(layerOf(both, "off_hand_weapon")).toBe(offHand);
    expect(layerOf(both, "weapon").id).toBe("sword");
    expect(layerOf(alone, "off_hand_weapon").id).toBe("shield");
    expect(layerOf(alone, "weapon")).toBeNull();
    expect(layerOf(both, "hands")).toBeNull();
    expect(layerOf(undefined, "weapon")).toBeNull();
  });
});

describe("missing art names its sheet", () => {
  const cell = (name: string, direction = "down"): PreviewCell => cellsFor([{ name, play: name, mounted: false, directions: [direction] }], direction)[0]!;
  const piece = (over: object = {}) => ({ sheet: "mitts", broken: null, flaw: null, template: body, ...over });
  const drawn = (frames: number, empty = 0) => ({ frames, empty });

  test("nothing to say when every frame is drawn", () => {
    expect(artNote(piece(), cell("idle"), drawn(2))).toBeNull();
    expect(artNote(piece(), cell("wave"), drawn(1))).toBeNull();
  });

  test("a sheet that did not load", () => {
    expect(artNote(piece({ broken: "its picture could not be loaded", template: null }), cell("idle"), null)).toEqual({ level: "problem", text: "mitts: its picture could not be loaded" });
  });

  test("an animation the sheet lacks: not drawn, or drawn as another", () => {
    const only = piece({ template: { animations: { cast_idle: facing("down") } } });
    expect(artNote(only, cell("walk"), drawn(0))).toEqual({ level: "problem", text: "mitts: no frames for this animation" });
    expect(artNote(only, cell("mine"), drawn(1))).toEqual({ level: "problem", text: "mitts: no frames for this animation, drawn as cast idle" });
  });

  test("a direction the sheet lacks", () => {
    expect(artNote(piece(), cell("mine", "up"), drawn(1))).toEqual({ level: "problem", text: "mitts: no frames for this direction, drawn in another" });
  });

  test("empty frames are only a hint, unless the picture is too small", () => {
    expect(artNote(piece(), cell("idle"), drawn(3, 3))).toEqual({ level: "hint", text: "mitts: nothing drawn here" });
    expect(artNote(piece(), cell("idle"), drawn(3, 1))).toEqual({ level: "hint", text: "mitts: 1 of 3 frames are empty" });
    expect(artNote(piece({ flaw: "too small" }), cell("idle"), drawn(3, 1))).toEqual({ level: "problem", text: "mitts: too small" });
  });

  test("a picture smaller than its frames", () => {
    const grid = { columns: 4, rows: 2, frameWidth: 32, frameHeight: 16 };
    expect(pictureProblem(grid, 128, 32)).toBeNull();
    expect(pictureProblem(grid, 128, 16)).toBe("its picture is 128 x 16, and its frames need 128 x 32");
  });
});

describe("stepping through the frames", () => {
  const layer = (delays: number[], start = 1000) => ({ frames: delays.map((delay) => ({ delay })), currentFrame: 0, lastFrameTime: start });

  test("forward and back show the same pictures, with layers of different frames", () => {
    const layers = { body: layer([150, 150, 150]), head: layer([100, 300]), feet: layer([1000]) }, all = Object.values(layers);
    const shown = () => all.map((l) => l.currentFrame).join();
    const seen = [shown()];
    // The game's own update moves the frames; the step only says until when.
    for (let i = 0; i < 6; i++) {
      updateLayeredAnimation({ layers } as any, 0, nextFrameAt(all)!);
      seen.push(shown());
    }
    expect(seen).toEqual(["0,0,0", "0,1,0", "1,1,0", "2,1,0", "2,0,0", "0,0,0", "0,1,0"]);
    const back = [shown()];
    for (let i = 0; i < 6; i++) {
      stepBack(all);
      back.push(shown());
    }
    expect(back).toEqual([...seen].reverse());
  });

  test("back from the first picture is the last one", () => {
    const only = layer([100, 200]);
    expect(stepBack([only])).toBe(800);
    expect(only).toMatchObject({ currentFrame: 1, lastFrameTime: 800 });
  });

  test("nothing to step where no layer moves", () => {
    expect(nextFrameAt([layer([1000])])).toBeNull();
    expect(stepBack([layer([1000]), layer([])])).toBeNull();
  });

  test("says which frame the character is on", () => {
    expect(frameWords({ body: { ...layer([1, 1, 1]), currentFrame: 1 }, head: layer([1, 1]), mount: null })).toBe("Body frame 2 of 3, head frame 1 of 2");
  });
});

test("the picture has room for what every frame shows, and it is drawn inside it", () => {
  const frames = [
    { width: 64, height: 64, offset: { x: 0, y: -25 }, box: { left: 20, top: 10, right: 44, bottom: 60 } },
    { width: 32, height: 32, offset: { x: 20, y: 5 }, box: { left: 0, top: 0, right: 32, bottom: 32 } },
    { width: 640, height: 640, box: null },
  ];
  const room = extentOf(frames);
  expect(room).toEqual({ left: 12, top: 47, right: 36, bottom: 21 });
  expect(extentOf([])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  const at: number[][] = [];
  const context = { drawImage: (_image: unknown, x: number, y: number) => at.push([x, y]) };
  const page = (globalThis as any).document;
  (globalThis as any).document = { createElement: () => ({ getContext: () => null }) };
  try {
    drawLayers(context as any, frames.slice(0, 2).map((frame) => ({ frames: [{ ...frame, imageElement: { complete: true } }], currentFrame: 0 })) as any, room.left, room.top);
  } finally {
    (globalThis as any).document = page;
  }
  // where the first frame's own pixels begin: the top left corner
  expect([at[0]![0]! + 20, at[0]![1]! + 10]).toEqual([0, 0]);
  expect(at[1]).toEqual([16, 36]);
});

describe("files that are not in the game", () => {
  const slots = wornSlots({ slots: ["helmet", "gloves", "weapon", "shield"], drawnSlots: { helmet: "helmet", gloves: "hands", weapon: "weapon", shield: "off_hand_weapon" } });
  const slotOf = (name: string) => slotOfFile(name, slots, [{ name: "Old Staff", equipment_slot: "weapon" }, { name: "Cap", sprite_sheet: "tin_lid", equipment_slot: "helmet" }]);

  test("go in the slot of the item they are the sheet of, or the one their name speaks of", () => {
    expect(["old staff.png", "old_staff.png", "tin_lid.png", "Iron Helmet v2.png", "iron-hands.png", "steel_mount.png"].map(slotOf)).toEqual(["weapon", "weapon", "helmet", "helmet", "gloves", OWN_MOUNT]);
    expect(slotOf("off_hand_weapon_2.png")).toBe("shield");
    expect(slotOf("sketch.png")).toBe("");
  });

  test("have the frames the game gives their slot, and their own picture", () => {
    const art = { name: "lid.png", imageUrl: "blob:1", frames: null, version: 4 };
    expect(ownSheet("https://a", art, "helmet")).toEqual({ name: "lid.png#4", templateUrl: "https://a/sprite-sheet-template?name=armor_head_base", imageUrl: "blob:1" });
    expect(ownSheet("https://a", art, "hands").templateUrl).toEndWith("armor_body_base");
    expect(ownSheet("https://a", art, OWN_MOUNT).templateUrl).toEndWith("player_mount_base");
  });

  test("or frames of their own; a changed file is another sheet", () => {
    const art = { name: "lid.png", imageUrl: "blob:1", frames: { name: "x", imageSource: "x.png", frameWidth: 32, animations: {} }, version: 1 };
    expect(ownSheet("https://a", art, "helmet")).toMatchObject({ name: "lid.png#1", imageSource: "blob:1", frameWidth: 32 });
    expect(ownSheet("https://a", { ...art, version: 2 }, "helmet").name).not.toBe("lid.png#1");
  });
});
